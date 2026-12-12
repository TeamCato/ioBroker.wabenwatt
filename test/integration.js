const path = require('path');
const http = require('http');
const { tests } = require('@iobroker/testing');
const { expect } = require('chai');

// A stand-in for the wabenwatt API: whoami names a plant, reports are recorded.
function startFakeApi() {
    const reports = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            if (req.headers.authorization !== 'Bearer test-token') {
                res.writeHead(401, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: { code: 'PLANT_TOKEN_INVALID', message: 'unknown token' } }));
                return;
            }
            if (req.method === 'GET' && req.url === '/whoami') {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ deviceType: 'plant', plantId: 'p1', name: 'Testdach' }));
                return;
            }
            if (req.method === 'POST' && req.url === '/report') {
                reports.push({ body: JSON.parse(body), client: req.headers['x-wabenwatt-client'] });
                res.writeHead(204);
                res.end();
                return;
            }
            res.writeHead(404);
            res.end();
        });
    });
    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve({ server, reports, port: server.address().port }));
    });
}

tests.integration(path.join(__dirname, '..'), {
    defineAdditionalTests({ suite }) {
        suite('Reporting a PV plant', (getHarness) => {
            let api;
            before(async () => {
                api = await startFakeApi();
            });
            after(() => api.server.close());

            it('reports the configured data point and marks the instance connected', async function () {
                this.timeout(60_000);
                const harness = getHarness();
                await harness.objects.setObjectAsync('0_userdata.0.pv', {
                    type: 'state',
                    common: { name: 'PV', type: 'number', role: 'value.power', unit: 'kW', read: true, write: true },
                    native: {},
                });
                await harness.states.setStateAsync('0_userdata.0.pv', { val: 1.25, ack: true });
                await harness.changeAdapterConfig('wabenwatt', {
                    native: {
                        deviceType: 'pv',
                        token: 'test-token',
                        pvStates: [{ id: '0_userdata.0.pv' }],
                        reportUrl: `http://127.0.0.1:${api.port}/report`,
                        whoamiUrl: `http://127.0.0.1:${api.port}/whoami`,
                    },
                });
                await harness.startAdapterAndWait(true);

                expect(api.reports[0].body).to.deep.equal({ powerW: 1250 });
                expect(api.reports[0].client).to.match(/^wabenwatt-iobroker\/\d+\.\d+\.\d+/);
                const status = await harness.states.getStateAsync('wabenwatt.0.info.status');
                expect(status.val).to.equal('ok');
                const device = await harness.states.getStateAsync('wabenwatt.0.info.device');
                expect(device.val).to.equal('Testdach');
                const reported = await harness.states.getStateAsync('wabenwatt.0.reported.powerW');
                expect(reported.val).to.equal(1250);
            });
        });
    },
});
