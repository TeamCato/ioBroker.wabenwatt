# wabenwatt für ioBroker

Meldet die aktuelle Leistung deiner PV-Anlage, deines Hausspeichers und deines Zählers jede Minute an [wabenwatt.de](https://wabenwatt.de).

1. Gerät auf wabenwatt.de anlegen und den Token von der Seite des Geräts kopieren.
2. Je Gerät eine Instanz dieses Adapters anlegen.
3. In den Einstellungen den Gerätetyp wählen, Token einfügen, **Token prüfen** drücken.
4. Datenpunkte wählen. Bei Steckersolar die AC-Leistung, bei einem Hybrid-Wechselrichter die DC-Leistung der Strings. Beim Hausspeicher erwartet wabenwatt positiv = Entladen, beim Zähler positiv = Bezug. Passt das Vorzeichen nicht, „Vorzeichen umkehren“ einschalten.

Hat ein Datenpunkt keinen Wert oder ist er älter als das „Höchstalter eines Werts“, wird nichts gemeldet.
