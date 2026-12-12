// Typings for adapter.config; mirrors "native" in io-package.json.
declare global {
    namespace ioBroker {
        interface AdapterConfig {
            deviceType: string;
            token: string;
            /** jsonConfig table rows, one data point each. */
            pvStates: { id: string }[];
            batteryMode: 'signed' | 'pair';
            batteryState: string;
            batteryInvert: boolean;
            batteryChargeState: string;
            batteryDischargeState: string;
            socState: string;
            meterMode: 'signed' | 'pair';
            gridState: string;
            gridInvert: boolean;
            gridImportState: string;
            gridExportState: string;
            maxAgeMinutes: number;
            /** Empty = production. Not in the admin UI, for local tests only. */
            reportUrl: string;
            whoamiUrl: string;
        }
    }
}

export {};
