# Passkey-Wallet

## Wallet öffnen

Wähle beim DFX-Login **DFX Wallet** und entsperre die Wallet über die Passkey-Anmeldung.

![Anmeldung mit Wallet-Vorschau und der Schaltfläche Log in](../screenshots/baseline/passkey-login.spec.ts-passkey-login-available-chromium-darwin.png)

Lehnst du die Passkey-Anfrage ab, zeigt die Kontenwahl oben dieselbe Wallet-Karte ohne Namen und fragt, ob du schon
ein Konto hast. Für eine neue Wallet wählst du dort **Open a new account**, gibst einen Namen ein und bestätigst
**Create wallet**.

![Willkommensschritt mit Wallet-Vorschau, Namensfeld und Schaltfläche Create wallet](../screenshots/baseline/passkey-login.spec.ts-passkey-login-welcome-chromium-darwin.png)

Gib einen Namen mit höchstens 64 Zeichen und 64 UTF-8-Bytes ein. Sonderzeichen und Emojis können mehr als ein
Byte belegen. Bei ungültigem Namen erscheint die Fehlermeldung rot unter dem Hinweis zum Namen.

![Markiertes Namensfeld mit Fehlermeldung im Dialog zum Erstellen einer Wallet](../screenshots/baseline/passkey-login.spec.ts-passkey-login-welcome-invalid-chromium-darwin.png)

Lehnt die Wallet den Namen ab, steht der Fehler im Willkommensschritt rot unter dem Hinweis zum Namen. Brichst du die
Passkey-Abfrage ab, kommst du mit demselben Namen in den Willkommensschritt zurück. Zeigt das Erstellen eine
Fehlerkarte, wähle **Try again**. Ein eigener Hinweis erscheint, wenn der gewählte
Passkey keine Wallet speichern kann. Passt der Passkey nicht zu den Adressen dieses Kontos, öffnet sich die Wallet
nicht; auch das nennt ein eigener Hinweis, und **Try again** versucht es erneut.

![Registrierungsfehler mit einem Hinweis und der Schaltfläche Try again](../screenshots/baseline/passkey-login.spec.ts-passkey-login-error-chromium-darwin.png)

![Hinweis auf einen Passkey, der keine Wallet speichern kann](../screenshots/baseline/passkey-login.spec.ts-passkey-login-prf-chromium-darwin.png)

Während der neue Passkey entsteht, zeigt zuerst die Wallet-Karte den gewählten Namen, darunter steht **Creating your wallet**.
Dein Browser bittet, den Passkey zu speichern. **Cancel** schliesst diese Ansicht, und die App öffnet danach keine Wallet. Die Abfrage des Browsers und die Anfrage an wallet-api laufen dabei weiter, ein Passkey und ein Konto können also trotzdem entstehen.

![Creating your wallet mit der Wallet-Karte, dem Hinweis zum Speichern des Passkeys und der Schaltfläche Cancel](../screenshots/baseline/passkey-login.spec.ts-passkey-login-creating-chromium-darwin.png)

Während der Vorbereitung einer Anmeldung siehst du die DFX-Ladeanimation. **Close** schliesst diese Ansicht, und die App öffnet danach keine Wallet, auch wenn die Anmeldung im Browser noch zu Ende läuft.

![DFX-Ladeanimation mit Status der Passkey-Anmeldung und der Schaltfläche Close](../screenshots/baseline/passkey-login.spec.ts-passkey-login-preparing-chromium-darwin.png)

Falls sich die Wallet mit dem gewählten Passkey nicht öffnen lässt, wähle **Log in** und bestätige den Passkey dieser Wallet.

![Hinweis bei fehlgeschlagener Passkey-Anmeldung mit der Schaltfläche Log in](../screenshots/baseline/passkey-login.spec.ts-passkey-login-failed-chromium-darwin.png)

Nennt wallet-api ein Spark-Netz, das diese App nicht annimmt (einen unbekannten Wert oder das Testnetz in Production),
bricht die Anmeldung ab, statt ohne Lightning weiterzumachen: Es steht **The wallet service runs on a network this app
does not accept. The wallet was not opened.** mit **Try again**. Die Wallet wurde dann nicht geöffnet, und nichts
wurde abgeleitet, gelesen oder registriert. Das gilt auch, solange Lightning ausgeschaltet ist.

Wenn DFX zu einem Passkey keine Wallet findet, kannst du die Anmeldung wiederholen oder eine neue Wallet erstellen.

![Hinweis für einen Passkey ohne zugeordnete Wallet mit den Aktionen Try again und Open a new account](../screenshots/baseline/passkey-login.spec.ts-passkey-login-unknown-chromium-darwin.png)

Ein Hinweis mit **Close** zeigt dir, wenn dein Browser oder dein Betriebssystem keine Passkey-Anmeldung erlaubt.

![Hinweis auf eine nicht unterstützte Betriebssystemversion](../screenshots/baseline/passkey-login.spec.ts-passkey-login-os-chromium-darwin.png)

Öffnet sich die Wallet innerhalb von Telegram oder einer anderen App, wähle **Open in browser**. Bei Bedarf kannst
du die Adresse mit **Copy link** kopieren und in Safari oder Chrome öffnen. Auf dem iPhone zeigt der Hinweis, wo du
das Browsersymbol findest.

![Passkey-Hinweis für den Browser innerhalb einer App auf dem iPhone](../screenshots/baseline/passkey-login.spec.ts-passkey-login-inapp-ios-chromium-darwin.png)

## Guthaben und Verlauf ansehen

Die Startseite zeigt das Gesamtguthaben und den Transaktionsverlauf. Über **Show wallet** öffnest du die
Guthabengrafik mit Zeitraumauswahl und siehst die verfügbaren Wallet-Adressen. In den Einstellungen kannst du
die Anzeige zwischen CHF, EUR und USD umstellen.

![Wallet-Startseite mit Gesamtguthaben, Transaktionsverlauf und den Aktionen Receive und Send](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-start-chromium-darwin.png)

![Wallet-Startseite mit Gesamtguthaben in Euro](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-start-eur-chromium-darwin.png)

In der aufgeklappten Wallet kannst du zwischen einem Tag, einer Woche, einem Monat, einem Jahr und dem gesamten
Zeitraum wechseln. Unter **Addresses** kopierst du die gewünschte Adresse mit dem Kopiersymbol. **Hide wallet**
klappt die Ansicht wieder ein.

![Aufgeklappte Wallet mit Zeitraumauswahl, Bitcoin-Bestand und Schaltfläche Copy address](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-expanded-chromium-darwin.png)

Wenn die Bitcoin-Kontodaten vorübergehend fehlen, markiert die Wallet die betreffenden Werte als nicht verfügbar
und zeigt die Fehlermeldung. Die Wallet-Adresse bleibt sichtbar, sofern wallet-api ihren Empfangsindex schon
genannt hat; vorher steht in der Bitcoin-Zeile **The receive address is not known yet. Please try again in a few
seconds.**

![Aufgeklappte Wallet bei nicht verfügbaren Bitcoin-Kontodaten](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-bitcoin-offline-chromium-darwin.png)

Unter **History** stehen die jüngsten Transaktionen. **Show more** erweitert die Liste. Ein ausstehender Vorgang
zeigt seinen Status unter dem Datum.

![Wallet-Verlauf mit eingehenden und ausgehenden Transaktionen sowie der Aktion Show more](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-populated-chromium-darwin.png)

![Erweiterter Verlauf nach der Auswahl von Show more](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-expanded-chromium-darwin.png)

Zahlungen, die wallet-api noch sendet oder nicht senden konnte, stehen über dem Verlauf unter **Outgoing payments**,
mit dem Status von wallet-api: **Being sent** (wallet-api hält die signierte Zahlung, das Netzwerk hat sie noch nicht
angenommen), **Sent, waiting for confirmation**, **Refused by the Bitcoin network** oder **Could not be sent**. Die
Liste kommt aus der Kontoantwort von wallet-api (`unresolvedPayment`, `outgoing`) und ist deshalb auch nach einem
Neuladen oder einer neuen Anmeldung da; die App hält dafür nichts selbst fest. Eine bestätigte Zahlung steht im
Verlauf, nicht in dieser Liste. Ein Eintrag öffnet seine Transaktionsseite mit demselben Status.

![Startseite mit Outgoing payments: eine Zahlung wird gesendet, eine wurde vom Netzwerk abgelehnt](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-home-outgoing-chromium-linux.png)

![Transaktionsseite einer Zahlung, die wallet-api noch sendet](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-sending-chromium-linux.png)

Ohne bisherige Transaktionen zeigt der Verlauf **No transactions yet.**

![Leerer Transaktionsverlauf](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-empty-chromium-darwin.png)

Wenn weitere Einträge gerade geladen werden, siehst du Platzhalter. Falls das Laden fehlschlägt, wähle **Try again**.

![Hinweis beim fehlgeschlagenen Laden weiterer Transaktionen und Schaltfläche Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-error-chromium-darwin.png)

## Bitcoin empfangen oder per Banküberweisung kaufen

Wähle in der Wallet **Receive**, um deine Bitcoin-Adresse mit QR-Code zu öffnen. Mit **Copy** kopierst du die
vollständige Adresse. **Share** erscheint, wenn dein Browser das Teilen unterstützt. Einen eigenen Hinweistext
neben dem QR-Code gibt es im Erfolgsfall nicht.

Welche Adresse gezeigt wird, wählt wallet-api: Das Gerät schickt seine ersten 50 Empfangsadressen
(`BitcoinSend.receiveAccount()`), wallet-api sucht die erste unbenutzte und nennt ihren Index. Das Gerät leitet die
Adresse an diesem Index selbst ab und nimmt die Antwort nur an, wenn der Index eine ganze Zahl von 0 bis 49 ist und
die genannte Adresse mit der eigenen übereinstimmt. Hat wallet-api noch keinen Index genannt, zeigt die Seite keine
Adresse, sondern **The receive address is not known yet. Please try again in a few seconds.** Solange wallet-api die
Wallet noch synchronisiert, fragt die App bis zu zwölfmal im Abstand von fünf Sekunden nach.

![Empfangsseite, bevor wallet-api einen Empfangsindex genannt hat](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-receive-pending-chromium-linux.png)

Die Kachel **Bank purchase** führt nach erfolgreicher DFX-Anmeldung zur DFX-Kaufseite (/buy), als neuer Eintrag im
Verlauf: **Zurück** im Browser führt wieder hierher. Sie bleibt in jedem Zustand
dieser Seite im Bild. Solange die Wallet noch lädt, gibt es keine Adresskarte, und **Bank purchase** ist
sichtbar und deaktiviert. Kann die Adresse nicht gelesen werden, fehlt die Adresskarte, über der Fläche steht die
Fehlermeldung rot, und **Bank purchase** bleibt sichtbar und deaktiviert.

![Empfangsseite mit QR-Code, gruppierter Bitcoin-Adresse und den Kacheln Copy und Bank purchase](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-receive-bitcoin-chromium-darwin.png)

![Empfangsseite am Desktop mit QR-Code und den Kacheln Copy, Share und Bank purchase](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-receive-bitcoin-share-chromium-darwin.png)

![Mobile Empfangsseite mit QR-Code und den Kacheln Copy, Share und Bank purchase](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-receive-bitcoin-share-chromium-darwin.png)

Während die DFX-Anmeldung läuft, bleibt **Bank purchase** auf derselben Seite deaktiviert.

![Empfangsseite am Desktop mit deaktivierter Kachel Bank purchase während der DFX-Anmeldung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-receive-bank-pending-chromium-darwin.png)

![Mobile Empfangsseite mit deaktivierter Kachel Bank purchase während der DFX-Anmeldung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-receive-bank-pending-chromium-darwin.png)

Schlägt die Anmeldung fehl, steht unter der Adresskarte **DFX could not be reached** mit **Your wallet is fine.
Try again in a moment.** **Bank purchase** bleibt sichtbar und ist danach wieder aktiv.

![Empfangsseite am Desktop mit dem Hinweis DFX could not be reached](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-receive-bank-error-chromium-darwin.png)

![Mobile Empfangsseite mit dem Hinweis DFX could not be reached](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-receive-bank-error-chromium-darwin.png)

Dieselbe Empfangsseite mit Teilen bei 390×667 und 390×560:

![Empfangsseite bei 390×667 mit QR-Code und den Kacheln Copy, Share und Bank purchase](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-receive-bitcoin-share-h667-chromium-darwin.png)

![Empfangsseite bei 390×560 mit QR-Code und den Kacheln Copy, Share und Bank purchase](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-receive-bitcoin-share-h560-chromium-darwin.png)

## Lightning (Spark) empfangen

Lightning gibt es nur, wenn zwei Schalter an sind: der Schalter `walletSpark` der App (an in Develop und lokal, aus in
Staging und Production) und die Familie `spark` in der Konfiguration von wallet-api (`GET /v1/wallet/config`), die
heute in jeder gehosteten Umgebung aus ist. Ist einer von beiden aus, zeigt die Wallet nichts davon, baut keine
Spark-Sitzung auf, schickt keine Anfrage an `/v1/wallet/spark/*` und lädt das Signiermodul nicht.

Sind beide an, öffnet die Wallet nach dem Entsperren eine Spark-Sitzung und schliesst sie beim Sperren, beim Abmelden
und beim Verlassen der Wallet. Das Gerät signiert nur; Guthaben, Rechnungen und die Spark-Adresse kommen von
wallet-api, im Netz, das wallet-api nennt (`sparkNetwork`). Auf der Startseite steht unter den Aktionen die Zeile
**Lightning (Spark)** mit dem Guthaben in Sats und darunter **Updated** mit dem Zeitpunkt, zu dem wallet-api das
Guthaben zuletzt synchronisiert hat. Solange wallet-api noch kein Guthaben nennt, steht dort **Syncing…**; schlägt
das Lesen fehl, **The Lightning balance could not be updated.** neben dem letzten bekannten Guthaben. Unter den Sats
steht der Wert des Guthabens in der Anzeigewährung der Wallet (CHF, EUR oder USD), so wie wallet-api ihn nennt
(`balance.fiat` des Pakets, Entscheid vom 11.12.2026): Die App rechnet nichts selbst um und zeigt den Wert nur, wenn
wallet-api für diese Währung einen nennt, sonst nichts. Fehlt wallet-api der Kurs einer der drei Währungen (`stale`),
steht unter dem Wert **Not every price is current.**

Läuft die Sitzung nicht, sagt dieselbe Zeile, warum: **Connecting to Lightning…** beim Start, **Lightning is paused
while this page is in the background or offline.**, **Lightning is not reachable right now. Trying again…**, und nach
einem endgültigen Stopp **Lightning is switched off.** (wallet-api hat die Familie ausgeschaltet), **The wallet is
locked. Open it again to use Lightning.**, **Your wallet session has ended. Open the wallet again to use Lightning.**,
**Lightning of this wallet is open in another account. Close it there first.** oder, für jeden anderen Grund,
**Lightning could not be started for this wallet.**

Lightning-Zahlungen sind Überweisungen an den Spark-Dienstleister (SSP), und das Gerät signiert sie nur an den SSP,
den das Paket für das Netz fest eingebaut hat. Eine einzige Ausnahme gibt es für den lokalen Full-Stack-Test, der
eigene Spark-Operatoren und einen eigenen SSP betreibt: Läuft wallet-api lokal (`ENVIRONMENT=loc`) auf Spark-Regtest,
nennt seine Konfiguration diesen SSP (`sparkLocalSsp: { identityPublicKey }` in `GET /v1/wallet/config`), und die
Spark-Sitzung signiert dann an ihn. Ob ein Build den genannten SSP annehmen darf, entscheidet das Paket: nur ein
lokaler Build (`loc`) auf Regtest. In jedem anderen Build (Develop, Staging, Production) und auf Mainnet lehnt das
Paket ihn ab; die Wallet baut dann keine Spark-Sitzung auf, schickt nichts und zeigt **Lightning could not be started
for this wallet.** Ein Server kann den SSP eines ausgelieferten Builds also nicht verschieben. Jede gehostete
wallet-api lässt das Feld weg; ohne das Feld ändert sich nichts.

Auf **Receive** steht neben Bitcoin die Wahl **Lightning**. Sie bietet **Lightning invoice** und **Spark address**:

- **Lightning invoice**: Betrag in Sats und Beschreibung sind freiwillig. **Create invoice** bleibt deaktiviert,
  solange der Betrag keine ganze Zahl ist; ob ein Betrag empfangen werden kann, entscheidet wallet-api. Während
  wallet-api die Rechnung erstellt, steht **Creating the invoice…**, danach der QR-Code der Rechnung mit Betrag,
  Beschreibung, **Copy**, **Share** (wenn der Browser teilen kann) und **New invoice**. Lehnt wallet-api ab, steht
  **The invoice could not be created** mit dem Satz von wallet-api (`userMessage`); **Try again** fragt dieselbe
  Rechnung noch einmal an und fehlt, wenn wallet-api die Ablehnung endgültig nennt (`retryable: false`); **Back**
  führt zum Formular zurück. Unter dem QR-Code steht **Expires** mit dem Ablauf der Rechnung aus der Antwort von
  wallet-api (`invoiceExpiresAt`); die App liest die Rechnung nicht selbst aus. Das Paket liest die Rechnung bei
  wallet-api nach, solange sie auf der Seite steht: Hat wallet-api ihre Zahlung gespeichert (`paid`), steht **Payment
  received** mit Betrag, Beschreibung und **Received** mit dem Zeitpunkt der Zahlung; ist sie unbezahlt abgelaufen
  (`expired`), steht **This invoice has expired.** In beiden Fällen bietet die Seite die Rechnung nicht mehr an,
  weder als QR-Code noch zum Kopieren oder Teilen, nur **New invoice**.
- **Spark address**: Die Wahl fragt wallet-api nach der Spark-Adresse (**Loading the Spark address…**) und zeigt sie
  als QR-Code mit **Copy** und **Share**. Das Gerät leitet keine Spark-Adresse mehr selbst ab; unter **Addresses**
  der aufgeklappten Wallet steht deshalb keine Lightning-Zeile.

Über beiden steht die Zeile **Lightning (Spark)** mit dem Guthaben. Die Wallet liest es alle 15 Sekunden neu: eine
eingegangene Zahlung zeigt sich dort, sobald wallet-api sie im Guthaben führt; eine Zahlung an die Spark-Adresse
zeigt sich nur dort. Eine Liste der Lightning-Zahlungen
gibt es in dieser Wallet noch nicht. Läuft die Sitzung nicht, zeigt die Wahl **Lightning** nur diese Zeile mit dem
Grund. Das Bezahlen über Lightning steht unter «Zielprüfung und Lightning».

Die Bilder dieser Zustände (`passkey-spark-home-*`, `passkey-spark-receive-*` unter «Passkey-Wallet: alle Zustände»)
entstehen mit einer festen Spark-Sitzung des Handbuchs, nicht mit einer Sitzung des Geräts.

## Bitcoin senden oder auf das Bankkonto verkaufen

Wähle **Send**. Die Seite öffnet direkt die Kamera mit dem Hinweis **Point the camera at a Bitcoin QR code**.
Darunter stehen genau vier Kacheln in einer Reihe: **Paste**, **Enter**, **Contacts** und **To bank**.
**Contacts** ist sichtbar und immer deaktiviert. **Back** in der Kopfzeile führt zur Wallet-Startseite zurück.

**To bank** öffnet nach der DFX-Anmeldung den Verkauf (/sell) als neuen Eintrag im Verlauf; bezahlt wird er über
dieselbe Zahlungsstrecke wie ein Senden aus der Wallet. Einen Tausch bietet
die Wallet nicht an; auf dem Tausch-Bildschirm bietet sie keine Zahlung an, dort stehen die Einzahlungsadresse und,
wenn die DFX API eine Zahlungsanforderung liefert, deren QR-Code für die manuelle Überweisung. Während die DFX-Anmeldung läuft, zeigt die Kachel **Opening…**, ist beschäftigt markiert
und deaktiviert. Solange sind auch **Paste** und **Enter** deaktiviert, und ein gescannter QR-Code wird nicht
übernommen. Danach steht sie wieder auf **To bank**.

![Sendeseite am Desktop mit der Kachel Opening… während der DFX-Anmeldung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-bank-pending-chromium-darwin.png)

![Mobile Sendeseite mit der Kachel Opening… während der DFX-Anmeldung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-bank-pending-chromium-darwin.png)

Schlägt die Anmeldung fehl, steht zwischen Kamera und Kacheln **DFX could not be reached** mit **Your wallet is
fine. Try again in a moment.** **To bank** bleibt im Bild und ist danach wieder aktiv.

![Sendeseite am Desktop mit dem Hinweis DFX could not be reached zwischen Kamera und Kacheln](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-bank-error-chromium-darwin.png)

![Mobile Sendeseite mit dem Hinweis DFX could not be reached zwischen Kamera und Kacheln](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-bank-error-chromium-darwin.png)

### Empfänger wählen

Du kannst einen QR-Code scannen, eine Adresse einfügen oder sie von Hand eingeben. Die App prüft das Format
einer Bitcoin-Adresse nicht. wallet-api entscheidet beim Vorbereiten der Zahlung, ob das Ziel gilt.

![Aktive Kamera am Desktop mit den Kacheln Paste, Enter, Contacts und To bank](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-camera-chromium-darwin.png)

![Aktive Handykamera mit den Kacheln Paste, Enter, Contacts und To bank](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-camera-chromium-darwin.png)

![Aktive Kamera bei 390×667](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-camera-h667-chromium-darwin.png)

![Aktive Kamera bei 390×560](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-camera-h560-chromium-darwin.png)

Ist die Kamera abgelehnt, steht in der Fläche **Camera access is off** mit **Allow the camera to scan a QR code,
or paste or enter the address below.** und der Schaltfläche **Allow camera**. Die vier Kacheln bleiben darunter.

![Desktop bei abgelehnter Kamera mit Allow camera und den vier Kacheln](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-denied-chromium-darwin.png)

![Telefon bei abgelehnter Kamera mit Allow camera und den vier Kacheln](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-denied-chromium-darwin.png)

Kann der Browser keinen QR-Code lesen, steht **QR scanning is not available in this browser.** Es gibt dann
keine Schaltfläche **Allow camera**.

![Desktop ohne QR-Scannen im Browser](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-scan-unsupported-chromium-darwin.png)

![Telefon ohne QR-Scannen im Browser](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-scan-unsupported-chromium-darwin.png)

**Paste** übernimmt jeden nicht leeren Text der Zwischenablage und öffnet die Betragsseite; das Format der
Adresse prüft die App nicht. Ist die Zwischenablage leer oder enthält nur Leerzeichen, steht **No Bitcoin
address to paste** mit **Copy a Bitcoin address first, or enter it by hand.** Es wird nichts zum Empfänger. Fehlt der Zugriff auf die Zwischenablage, steht an derselben Stelle
dieselbe Hinweiskarte mit **Paste is not available in this browser.**, ohne zweiten Satz.

![Desktop mit dem Hinweis Paste is not available in this browser](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-paste-chromium-darwin.png)

![Telefon mit dem Hinweis Paste is not available in this browser](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-paste-chromium-darwin.png)

![Desktop mit dem Hinweis No Bitcoin address to paste](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-paste-empty-chromium-darwin.png)

![Telefon mit dem Hinweis No Bitcoin address to paste](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-paste-empty-chromium-darwin.png)

**Enter** öffnet das Blatt **Enter address** mit dem Feld **Bitcoin address**. Der Hinweis nennt das Netz der
Wallet. Auf diesem Regtest-Host lautet er **Starts with bcrt1.** **Continue** bleibt deaktiviert, solange das
Feld leer ist, und wird aktiv, sobald etwas darin steht. Einen Satz, die Eingabe sei keine Bitcoin-Adresse,
gibt es nicht.

![Leeres Blatt Enter address am Desktop](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-manual-empty-chromium-darwin.png)

![Blatt Enter address am Desktop mit eingetragener Adresse und aktivem Continue](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-manual-chromium-darwin.png)

![Leeres Blatt Enter address auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-manual-empty-chromium-darwin.png)

![Blatt Enter address auf dem Telefon mit eingetragener Adresse und aktivem Continue](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-manual-chromium-darwin.png)

### Zielprüfung und Lightning

Meldet wallet-api in seiner Konfiguration `features.destinationCheck` (heute aus in Staging und Production), nimmt
die Sendeseite den gescannten, eingefügten oder eingegebenen Text nicht mehr unbesehen: Sie schickt ihn an
`POST /v1/wallet/destination` und zeigt solange **Checking the destination…**; **Paste** und **Enter** sind dann
deaktiviert. Die App liest dabei weder ein Präfix noch eine Rechnung oder eine BIP-21-Adresse aus; die Antwort von
wallet-api entscheidet den Weg. Ist die Prüfung aus, bleibt alles wie oben beschrieben, und die Seite schickt keine
Anfrage an diese Route.

- Lehnt wallet-api den Text ab (nicht erkannt, nicht unterstützt, anderes Netz, abgelaufen, zu viele Anfragen), steht
  auf der Kameraseite **This destination cannot be used** mit dem Satz von wallet-api (`userMessage`); einen Code
  zeigt die Seite nie. Die Kamera startet wieder.
- Nennt wallet-api eine Bitcoin-Adresse, läuft das Senden wie oben, mit der Adresse in der Form von wallet-api
  (`normalized`). Nennt die Antwort einen Betrag (ein BIP-21-Betrag), steht er im Betragsfeld, darunter **The amount
  comes from the scanned or pasted code.**, bis du den Betrag änderst.
- Nennt wallet-api eine Lightning-Rechnung oder eine Spark-Adresse, öffnet sich die Lightning-Zahlung. Sie braucht
  den Schalter `walletSpark`, die Familie `spark` und eine laufende Spark-Sitzung; sonst steht **This destination
  cannot be paid from this wallet.**, und die App versucht nichts.

Können beide Familien bezahlt werden, nennen die Texte der Kameraseite kein Netz mehr: **Point the camera at a QR
code**, im Blatt **Enter address** das Feld **Address or invoice** ohne den Hinweis auf das Bitcoin-Präfix, und bei
leerer Zwischenablage **Nothing to paste**.

Die Lightning-Zahlung zeigt zuerst **Payment** (Lightning invoice oder Spark address), **To**, bei einer Rechnung
mit Betrag den Betrag in Sats und **Expires** mit dem Ablauf aus der Antwort von wallet-api. Eine Rechnung ohne
Betrag und eine Spark-Adresse fragen nach dem Betrag: in Sats oder, solange wallet-api einen Preis der
Anzeigewährung nennt (`GET /v1/wallet/prices`), in CHF, EUR oder USD. Einen Betrag in der Anzeigewährung schickt die
App so, wie du ihn eingibst (`amountFiat`); wallet-api rechnet um, die App rundet und rechnet nichts. Eine Rechnung
mit Betrag fragt nach nichts. Eine Obergrenze gibst du nicht ein: Gebühr und Gesamtbetrag stehen in der
vorbereiteten Zahlung, bevor du bestätigst.

Steht eine Rechnung ohne Betrag oder eine Spark-Adresse in einem Code, der einen Betrag nennt (BIP-21), meldet
wallet-api diesen Betrag mit der Herkunft `uri` (Entscheid vom 11.12.2026). Die Seite zeigt ihn dann als **Amount**
mit dem Satz **The amount comes from the scanned or pasted code.**, fragt nach keinem Betrag, und bezahlt wird dieser
Betrag; in der vorbereiteten Zahlung bestätigst du ihn mit Gebühr und Gesamtbetrag. Nennt der Code einen anderen
Betrag als die Rechnung selbst, steht der Hinweis **The code names another amount (… sats). The amount of the invoice
is paid.**, und bezahlt wird der Betrag der Rechnung.

Solange Lightning an ist, läuft die Zielprüfung über die Spark-Sitzung der Wallet (dieselbe Route von wallet-api),
und **Continue** lässt das Wallet-Paket genau diese Antwort bezahlen (`sendDestination`): Welcher Betrag mitgeht, der
der Rechnung, der des Codes oder der eingegebene, entscheidet das Paket aus der Antwort von wallet-api, nicht die App.

Danach steht **Preparing the payment…**, dann die vorbereitete Zahlung: der Gesamtbetrag gross, darunter **Amount**,
**Fee**, **Total**, bei einem Betrag in der Anzeigewährung **Amount you entered** und **Price of 1 BTC** mit dem
Kurs und Zeitpunkt von wallet-api, **Expires** und **Offer valid until**. Nennt die vorbereitete Zahlung Betrag,
Gebühr oder Gesamtbetrag nicht, bleibt **Confirm and send** deaktiviert, und es steht **This payment cannot be
confirmed: its amount, fee or total is missing.** **Confirm and send** lässt das Gerät genau die gezeigten Sats
signieren und nichts darüber, **Refresh the offer** holt ein aktuelles Angebot, **Back** lehnt ab und führt zur Kamera
zurück. Ist ein Angebot abgelaufen, erneuert das Paket es selbst und fragt nur dann noch einmal, wenn sich Betrag
oder Gebühr geändert haben; dann steht **The amount or the fee has changed. Please check the payment again.**
Während das Gerät signiert und die Zahlung verfolgt wird, steht **Sending…**

Am Ende steht der Status von wallet-api: **Payment sent** für eine bezahlte Zahlung; **The payment failed. Nothing
was sent.**, **The payment was refused. Nothing was sent.** oder **The payment expired. Nothing was sent.** mit **New
payment**; oder **The result of this payment is not known yet. Do not pay it again.** mit **Check again**, solange
wallet-api den Ausgang nicht kennt oder die Zahlung noch unterwegs ist. In diesem Fall bietet die Seite keine neue
Zahlung an. Scheitert die Anfrage selbst, steht **The payment could not be completed** mit dem Satz von wallet-api;
**Try again** wiederholt dieselbe Zahlung mit derselben Anfragekennung und fehlt, wenn wallet-api die Ablehnung
endgültig nennt. Ist zu einer Rechnung schon eine Zahlung unterwegs, führt **Show the payment that is on its way**
zu ihr, statt noch einmal zu bezahlen.

Welche Lightning-Zahlungen noch nicht zu Ende sind, sagt allein wallet-api (Entscheid vom 11.12.2026): Die Wallet
liest die Liste der offenen Zahlungen des Kontos (`GET /v1/wallet/spark/sends`) beim Start der Spark-Sitzung und mit
jeder Aktualisierung. Im Browser hält die App dazu nichts fest, weder im `sessionStorage` noch im `localStorage`; nach
einem Neuladen, in einem anderen Tab und auf einem anderen Gerät steht dasselbe. Nennt die Liste eine offene Zahlung,
steht auf der Startseite unter der Zeile **Lightning (Spark)** und auf der Kameraseite von **Send** der Hinweis
**A Lightning payment is unfinished** mit **Show**. **Show** öffnet **Unfinished Lightning payments** mit einer Karte
je Zahlung (Ziel, Betrag wie eingegeben, Beginn) und genau dem, was das Wallet-Paket für diese Zeile vorsieht:

- Eine signierte Zahlung: **This payment is on its way. It is only checked, never paid again.** mit **Check this
  payment**. Sie wird nur gelesen, nie erneut signiert, erneuert, abgelehnt oder bezahlt.
- Eine noch nicht signierte Zahlung mit Anfragekennung: **This payment was started but not confirmed yet.** mit
  **Continue this payment**. Sie wird mit derselben Anfragekennung wieder aufgenommen, sodass wallet-api dieselbe
  Zahlung beantwortet und nie eine zweite anlegt, und du bestätigst Betrag, Gebühr und Gesamtbetrag erneut.
- Eine noch nicht signierte Zahlung ohne Anfragekennung: **This payment cannot be continued here. It can only be
  declined or left to expire.**

**Decline this payment** steht nur bei einer vorbereiteten, nicht signierten Zahlung: wallet-api lehnt nur eine
vorbereitete ab, eine erst angefragte nicht. Lehnt wallet-api das Ablehnen ab oder lässt sich die Liste nicht lesen,
steht **The unfinished payments could not be updated.** über den zuletzt gelesenen Zeilen. Ist keine Zahlung mehr
offen, steht **No Lightning payment is unfinished.**

### Betrag

**Back** in der Kopfzeile führt zur Kamera zurück, nicht zur Startseite. Die Zeile **To** zeigt die kurze
Adresse und **Change**. Der Betrag steht in Sats. Darunter steht keine Fiat-Zeile. Die App rechnet nichts um.
Ist das Bitcoin-Guthaben von wallet-api bekannt, steht **Available … sats**, derselbe Wert wie auf der
Startseite. Die Zahl im Feld beginnt bei 48 px und wird in Zweierschritten verkleinert, bis die Ziffern in das
Feld passen, mindestens auf 16 px. Die Einheit **sats** liegt rechts im Feld.

**Send everything** ist eine einfache Schaltfläche. Sie setzt den Modus und zeigt **The network fee is taken
from the amount.** statt einer Zahl, in einem Kasten von der Grösse des Betragsfelds und auf höchstens zwei
Zeilen. **Continue** bleibt deaktiviert, bis der Betrag eine ganze Zahl ist
oder alles gesendet wird. Ob ein Betrag bezahlt werden kann (0, Staub, mehr als das Guthaben), entscheidet
wallet-api: die App prüft das nicht selbst und zeigt die Antwort von wallet-api.

![Leere Betragsseite am Desktop mit Available und deaktiviertem Continue](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-empty-chromium-darwin.png)

![Leere Betragsseite auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-empty-chromium-darwin.png)

![Betragsseite am Desktop mit 15000 sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-chromium-darwin.png)

![Betragsseite auf dem Telefon mit 15000 sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-chromium-darwin.png)

![Betragsseite bei 390×667 mit 15000 sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-h667-chromium-darwin.png)

![Betragsseite bei 390×560 mit 15000 sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-h560-chromium-darwin.png)

![Betragsfeld am Desktop mit 21 Ziffern](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-21-chromium-darwin.png)

![Betragsfeld auf dem Telefon mit 21 Ziffern](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-21-chromium-darwin.png)

![Betragsseite am Desktop mit The network fee is taken from the amount](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-all-chromium-darwin.png)

![Betragsseite auf dem Telefon mit The network fee is taken from the amount](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-all-chromium-darwin.png)

Lehnt wallet-api den Betrag ab (zum Beispiel `InsufficientFunds` oder `AmountInvalid`), zeigt **Check the
payment** den Hinweis **The payment could not be prepared** mit dem Satz von wallet-api (`userMessage`), etwa
**Your balance is not enough for this amount and the network fee.** Einen Code zeigt die App nie; eine Antwort ohne Satz zeigt den allgemeinen Text. Nennt
wallet-api die Ablehnung endgültig (`retryable: false`, wie bei `InsufficientFunds` und `AmountInvalid`), stehen dort
weder **Nothing was sent. Try again.** noch **Try again**, nur **Back**: dieselbe Anfrage kann nicht gelingen, der Satz
von wallet-api sagt, was zu tun ist. **Back** führt zum Betrag zurück, der eingegebene Betrag bleibt im Feld. Eine
Prüfung gegen das Guthaben im Client und eine Höchstzahl gibt es nicht.

![Desktop: wallet-api lehnt den Betrag ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-error-chromium-darwin.png)

![Telefon: wallet-api lehnt den Betrag ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-insufficient-funds-chromium-darwin.png)

### Zahlung prüfen

**Check the payment**. **Back** in der Kopfzeile und die Schaltfläche **Back** führen zum Betrag zurück. Der
Betrag in Sats ist die grosse Zahl, ohne Fiat. **Network fee** ist die Wahl **Fast**, **Normal** und **Slow**
mit dem sat/vB von wallet-api. Darunter stehen **To** (die gruppierte volle Adresse; bei einer
Viewport-Höhe von 700 px oder weniger ersetzt die Kurzform sie; der zugängliche Name bleibt die volle
Adresse) und **Network fee** in Sats, so wie wallet-api sie zurückgibt; eine Summe rechnet die App nicht selbst aus.
Die Schaltflächen sind **Back** und **Confirm and send**.

![Zahlungsprüfung am Desktop mit Normal, 15000 sats und 141 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-chromium-darwin.png)

![Zahlungsprüfung bei 390×667 mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-h667-chromium-darwin.png)

![Zahlungsprüfung bei 390×560 mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-h560-chromium-darwin.png)

![Zahlungsprüfung am Desktop mit Fast und 213 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-fast-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Fast](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-fast-chromium-darwin.png)

![Zahlungsprüfung am Desktop mit Slow und 71 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-slow-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Slow](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-slow-chromium-darwin.png)

Während die bestätigte Zahlung gesendet wird, ist die Schaltfläche **Sending…** und deaktiviert.

![Zahlungsprüfung am Desktop mit Sending…](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-sending-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Sending…](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-sending-chromium-darwin.png)

Schlägt die Vorbereitung fehl, bevor du bestätigst, und nennt wallet-api die Ablehnung nicht endgültig (eine
wiederholbare Ablehnung wie `AccountSyncPending`, eine fehlende Antwort oder ein Fehler des Geräts), steht **The
payment could not be prepared** mit **Nothing was sent. Try again.** und der Schaltfläche **Try again**. Das gilt auch nach einem Wechsel der Gebühr oder
einem geänderten Betrag: Betrag und Gebühr der vorherigen Prüfung stehen dann nicht mehr da. Jede Meldung von wallet-api oder vom Passkey
erscheint darunter als eigener Satz, ausser **Something went wrong. Please try again.**, das den Hinweis nur
wiederholen würde.

![Vorbereitung fehlgeschlagen am Desktop mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-error-chromium-darwin.png)

![Vorbereitung fehlgeschlagen auf dem Telefon mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-error-chromium-darwin.png)

Schlägt es nach der Bestätigung fehl, bevor die signierte Zahlung eingereicht ist, ist die echte Meldung der Titel.
Es gibt keinen Hinweis und kein **Try again**. **Back** führt zum Betrag zurück.

![Fehler nach der Bestätigung am Desktop](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-confirmed-error-chromium-darwin.png)

![Fehler nach der Bestätigung auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-confirmed-error-chromium-darwin.png)

Schlägt das Einreichen der signierten Zahlung fehl, zeigt die Seite die Antwort von wallet-api und entscheidet
nichts selbst nach einem Code. Bei `submit-unknown` (der Ausgang ist offen) steht **The payment may have been sent.**
mit **Try again submits this same payment again.** Lehnt wallet-api ab, steht ihr Satz für dich (`userMessage`),
zum Beispiel **Another payment from your account is still being sent. Please wait until it is sent or has failed.**;
eine Ablehnung ohne diesen Satz zeigt **The payment was refused.** Einen Code zeigt die Seite nie. **Try again** gibt
es bei `submit-unknown` und dort, wo wallet-api die Ablehnung als wiederholbar meldet (`retryable`); es reicht
dieselbe signierte Zahlung noch einmal ein (`submit()` des Pakets mit derselben Vorbereitung) und bereitet keine neue
vor; dabei steht **Sending…**, danach die Zahlungsbestätigung oder wieder die Antwort. Eine endgültige Ablehnung
bietet kein **Try again**. **Back** führt zum Betrag zurück. Nur solange die Seite die signierte Zahlung hält, gibt es **Try again**:
kehrst du über den Browserverlauf zur Seite zurück, steht nur noch die Meldung; über **Send** auf der Startseite
oder nach einem Neuladen ist auch sie weg: **Send** verwirft das festgehaltene Ergebnis, und die App hält es nur im
Speicher des Tabs, nicht im Browserspeicher. Ob eine zweite Zahlung abgelehnt
wird, solange eine eingereichte offen ist, entscheidet nicht die App, sondern wallet-api (CONTRIBUTING.md, «Where
the logic lives»): sie antwortet dann mit ihrem Satz, und die Startseite zeigt die offene Zahlung unter **Outgoing
payments**. Nach einer fehlgeschlagenen Zahlung lädt die Startseite die Kontoantwort neu.

![submit-unknown am Desktop mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-submit-unknown-chromium-darwin.png)

![submit-unknown auf dem Telefon mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-submit-unknown-chromium-darwin.png)

![submit-refused am Desktop mit der Antwort von wallet-api](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-submit-refused-chromium-darwin.png)

![submit-refused auf dem Telefon mit der Antwort von wallet-api](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-submit-refused-chromium-darwin.png)

### Zahlungsbestätigung

**Payment sent**, der Betrag in Sats, **To** mit der kurzen Adresse, **Status** **Waiting for confirmation**,
**Transaction** mit der kurzen Kennung und dem Kopier-Symbol, in derselben grauen Gruppe wie die Fakten der
Zahlungsprüfung. Das Symbol heisst für Screenreader **Copy transaction ID**, nach dem Kopieren **Copied**. **Done** führt zur
Wallet-Startseite zurück. Die Kopfzeile mit **Back** ist auf diesem Schritt nicht da. War die Zahlung schon
abgeschickt, bleibt der Satz **This payment was already submitted.**

![Desktop mit Payment sent, kurzer Kennung und Done](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-done-chromium-darwin.png)

![Telefon mit Payment sent, kurzer Kennung und Done](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-chromium-darwin.png)

![Payment sent bei 390×667](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-h667-chromium-darwin.png)

![Payment sent bei 390×560](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-h560-chromium-darwin.png)

Die früheren Adressen /wallet/buy und /wallet/sell sind keine eigenen Seiten mehr: Sie zeigen Empfangen bzw. Senden,
melden sich beim Öffnen bei DFX an und ersetzen sich danach durch /buy bzw. /sell. Schlägt die Anmeldung fehl, bleibt
die Seite stehen und zeigt **DFX could not be reached** wie die Kacheln.

Während die eigene Anfrage dieses Tabs für eine bestätigte Zahlung läuft, bleiben auf der Startseite **Settings**,
**Receive** und **Send** gesperrt. **Bank purchase** und **To bank** sind dann ebenfalls deaktiviert; ein Verkauf an
die Bank wird in dieser Zeit mit dem Satz abgelehnt, den wallet-api dafür verwendet. Danach entscheidet wallet-api. Ein Swap wird mit der
Passkey-Wallet nicht bezahlt.

Die Aufnahmen von Kamera, Betrag, Prüfung, Abschluss und Empfangen stehen bei 1280×720 und 390×844, dieselben
Schritte zusätzlich bei 390×667 und 390×560.
Der rechte Innenabstand von 52 px (`padding: 0 52px 0 12px`) ist der Platz für die Einheit **sats**. Auf einem
Telefon (Viewport höchstens 639 px breit), auf einem Host unter 720 px Höhe und auf dem Abschluss wird ein
Sende-Schritt, der höher ist als der freie Platz, abgeschnitten statt in der Fläche gescrollt. Auf einem
Desktop mit einer Scrollfläche von mindestens 720 px Höhe werden Betrag und Prüfung nicht abgeschnitten,
solange das sichtbare Fenster den Layout-Viewport nicht beschneidet.

## Einstellungen und Wiederherstellung

Öffne **Settings** über das Zahnrad auf der Wallet-Karte. Unter **Display** wählst du die Währung für das
angezeigte Guthaben und die Sprache der App. Die dunkel hinterlegte Schaltfläche zeigt die aktuelle Auswahl.

![Einstellungen mit Anzeige in CHF und ausgewählter Sprache Englisch](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-settings-display-chromium-darwin.png)

### Passkey vor jeder Zahlung

Unter **Payments** steht der Schalter **Passkey before every payment**. Es gibt ihn nur, wenn der Schalter
`walletPaymentConfirmation` der App an ist (an in Develop und lokal, aus in Staging und Production) und wallet-api
in seiner Konfiguration `features.paymentConfirmation` meldet (heute nur in Develop). Sonst zeigt die Wallet die
Gruppe nicht, schickt keine Anfrage an `/v1/wallet/payment-confirmation`, und beide Sendewege laufen wie bisher.

Die Einstellung gehört zum Wallet-Konto und liegt bei wallet-api, nicht auf dem Gerät; ohne Änderung ist sie aus.
Beim Öffnen der Einstellungen liest die Wallet den Wert (**Loading…**); schlägt das fehl, steht **The setting could
not be loaded.** mit **Try again**. Aus heisst **Payments are confirmed with the button.**, an **Every payment needs
your passkey.** Ein Klick auf den Schalter fragt den Passkey, in beide Richtungen: Währenddessen steht **Confirm with
your passkey…**, und der Schalter zeigt weiter den Wert von wallet-api. Erst mit der Antwort von wallet-api wechselt
er. Gibt die Passkey-Abfrage nichts her (abgebrochen, abgelaufen, vom Browser abgelehnt), bleibt der Wert, und es
steht **The passkey was not confirmed. The setting is unchanged.**; lehnt wallet-api ab, steht sein Satz.

Solange die Einstellung an ist, fragt das Paket vor jeder Zahlung den Passkey, bevor der Schlüssel signiert: für
Bitcoin und für Lightning. Die App verdrahtet das nur; die Prüfung läuft im Paket, und wallet-api nimmt eine Zahlung
ohne frische Passkey-Bestätigung nicht an. Der Ablauf bleibt: **Confirm and send**, danach die Passkey-Abfrage des
Browsers, danach die Signatur.

- **Bitcoin:** Nach **Confirm and send** steht auf der Schaltfläche **Confirm with your passkey…**, solange die
  Abfrage offen ist, danach **Sending…** Gibt die Abfrage nichts her, ist nichts signiert, und das Paket gibt die
  vorbereitete Zahlung wieder frei (ihre Coins sind sofort wieder verfügbar). Die Seite zeigt dann **The passkey was
  not confirmed** mit **Nothing was sent. Try again.**; **Try again** bereitet dieselbe Zahlung neu vor und zeigt sie
  wieder zur Bestätigung, **Back** führt zum Betrag zurück. Hat jemand die Einstellung erst eingeschaltet, nachdem
  die Zahlung sie gelesen hat, verlangt wallet-api den Passkey beim Einreichen: Das Paket fragt dann einmal und
  reicht dieselbe signierte Zahlung noch einmal ein. Gibt diese Abfrage nichts her, bleibt die signierte Zahlung
  erhalten; die Seite zeigt **The passkey was not confirmed. The payment was not sent yet.**, und **Try again**
  reicht dieselbe Zahlung erneut ein und fragt den Passkey wieder.
- **Lightning:** Nach **Confirm and send** steht **Confirm with your passkey…** (Stufe `verifying` des Pakets),
  danach **Sending…** Gibt die Abfrage nichts her, ist nichts signiert, und das Paket schliesst die Zahlung bei
  wallet-api; die Seite zeigt **The passkey was not confirmed** mit **The passkey was not confirmed. Nothing was
  sent.**, und **Try again** beginnt dieselbe Zahlung mit derselben Anfragekennung neu.
- **Verkauf auf das Bankkonto:** Ein Verkauf (**To bank**) bezahlt ohne die Prüfseite der Wallet, und zwischen dem
  Klick auf **Complete transaction in your wallet** und der Signatur liegen mehrere Anfragen. Manche Browser zeigen
  eine Passkey-Abfrage nur kurz nach einem Klick. Ist die Einstellung an, hält die Zahlung deshalb nach der
  Gebührenprüfung an und zeigt das Fenster **Check the payment** mit dem Betrag in Sats, **To** (der
  Einzahlungsadresse) und **Network fee**, so wie die vorbereitete Zahlung sie nennt. Erst der Klick auf **Confirm
  and send** führt zur Passkey-Abfrage des Browsers; zwischen diesem Klick und der Abfrage liegt nur die Anfrage der
  Challenge. **Back**, das Schliessen des Fensters oder eine Passkey-Abfrage ohne Ergebnis senden nichts: Das Paket
  gibt die vorbereitete Zahlung wieder frei, und der Verkaufsbildschirm bleibt auf dem Formular, wie nach einer in
  einer anderen Wallet abgelehnten Anfrage. Ob die Einstellung an ist, liest das Paket für jede Zahlung selbst; die
  App fragt dafür nichts zusätzlich ab. Ist die Einstellung aus, oder ist die Funktion aus, läuft der Verkauf wie
  bisher: ohne dieses Fenster und ohne weitere Anfrage.

Unter **Help** lädt **Reload data** Guthaben und Verlauf neu. Mit **Check passkey status** siehst du, wie viele
Passkeys zum Konto gehören. Über **Use another passkey** kommst du zurück zur Passkey-Anmeldung.

Wähle unter **Security** die Aktion **Export recovery phrase**. Lies alle sechs Hinweise und bestätige jeden einzeln.
Über **Show recovery phrase** bestätigst du anschließend mit deinem Passkey. Die App zeigt dir die zwölf Wörter
in ihrer Reihenfolge. Schreibe sie auf Papier, bewahre sie sicher auf und schließe die Ansicht mit **Done**.
Wer die Wörter kennt, kann über das Guthaben verfügen.

![Sicherheitshinweise vor der Anzeige der Wiederherstellungswörter](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-recovery-warnings-chromium-darwin.png)

![Sicherheitshinweise und Bestätigungsfelder auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-words-warnings-chromium-darwin.png)

Unter **Danger zone** kannst du den Passkey mit **Block passkey** dauerhaft sperren. Lies den Hinweis, bestätige
das Kontrollkästchen und wähle **Block**. Dafür bestätigst du ein letztes Mal mit deinem Passkey. Danach steht
wieder die Passkey-Anmeldung mit **The passkey wallet was revoked.**
Erscheint eine Fehlermeldung, bleibt sie zusammen mit den Aktionen im Dialog sichtbar.

![Sperrdialog mit bestätigtem Kontrollkästchen und Fehlermeldung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-revoke-active-chromium-darwin.png)

## Abbildungen

Die Screenshots sind Browseraufnahmen aus dem Testaufbau. In der [Passkey-Screenshotgruppe](../?group=passkey-wallet)
findest du auch die Desktop-Ansicht und die Varianten mit geöffneten Dialogen.
