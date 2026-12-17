# Passkey-Wallet

## Wallet öffnen

Wähle beim DFX-Login **DFX Wallet** und entsperre die Wallet über die Passkey-Anmeldung.

Lädst du die Seite neu oder öffnest die Wallet in einem neuen Tab desselben Browsers, bleibt sie offen, ohne erneute
Passkey-Anmeldung, solange die Sitzung gültig ist (höchstens 12 Stunden nach der Anmeldung; wo eingeschaltet). Der
Browser behält dafür die Wiederherstellungswörter nur verschlüsselt: mit einem Schlüssel, den kein Skript exportieren
kann, und mit einem Geheimnis der Sitzung, das der Wallet-Server nur herausgibt, solange die Sitzung gültig ist. Eine
Kopie des Browserprofils öffnet die Wörter nach dem Ende der Sitzung deshalb nicht. Solange die Sitzung gültig ist,
kann aber Schadcode auf der Seite (etwa eine bösartige Browser-Erweiterung) die Wallet öffnen; melde dich mit **Use
another passkey** ab, wenn du ein fremdes oder geteiltes Gerät verlässt. **Use another
passkey** in den Einstellungen, das Sperren des Passkeys und eine DFX-Abmeldung beenden das: Danach fragt die Wallet
wieder nach dem Passkey. Ist die Sitzung abgelaufen, erscheint die Passkey-Anmeldung. Weitere Wallets
(**Manage wallets** in den Einstellungen, wo eingeschaltet) zeigt die Wallet nach dem Neuladen nicht: Ihr Schlüssel
kommt aus der Passkey-Anmeldung und bleibt nur im Speicher des Tabs. Wähle **Use another passkey** und melde dich mit
dem Passkey an, dann sind sie wieder da.

![Anmeldung mit Wallet-Vorschau und der Schaltfläche Log in](../screenshots/baseline/passkey-login.spec.ts-passkey-login-available-chromium-darwin.png)

Lehnst du die Passkey-Anfrage ab, zeigt die Auswahl oben dieselbe Wallet-Karte ohne Namen und fragt **Do you already
have a DFX wallet?**. Mit **Log in with existing wallet** meldest du dich mit dem Passkey einer bestehenden Wallet an.
Für eine neue Wallet wählst du **Create a new wallet**, gibst einen Namen ein und bestätigst **Create wallet**.

![Willkommensschritt mit Wallet-Vorschau, Namensfeld und Schaltfläche Create wallet](../screenshots/baseline/passkey-login.spec.ts-passkey-login-welcome-chromium-darwin.png)

Gib einen Namen mit höchstens 64 Zeichen und 64 UTF-8-Bytes ein. Sonderzeichen und Emojis können mehr als ein
Byte belegen. Bei ungültigem Namen erscheint die Fehlermeldung rot unter dem Hinweis zum Namen.

![Markiertes Namensfeld mit Fehlermeldung im Dialog zum Erstellen einer Wallet](../screenshots/baseline/passkey-login.spec.ts-passkey-login-welcome-invalid-chromium-darwin.png)

Lehnt die Wallet den Namen ab, steht der Fehler im Willkommensschritt rot unter dem Hinweis zum Namen. Brichst du die
Passkey-Abfrage ab, kommst du mit demselben Namen in den Willkommensschritt zurück. Zeigt das Erstellen eine
Fehlerkarte, wähle **Try again**. Ein eigener Hinweis erscheint, wenn der gewählte
Passkey keine Wallet speichern kann. Passt der Passkey nicht zu den Adressen dieser Wallet, öffnet sich die Wallet
nicht; auch das nennt ein eigener Hinweis, und **Try again** versucht es erneut. Kann die Wallet zu einem Fehler
etwas Bestimmtes sagen, steht ein eigener verständlicher Satz da, zum Beispiel **The wallet service cannot be reached
right now. Your bitcoin is safe. Check your connection and try again in a moment.** Jeder andere Fehler zeigt
**Something went wrong. Your bitcoin is safe. Please try again.**; eine technische Meldung erscheint nie.

![Registrierungsfehler mit einem Hinweis und der Schaltfläche Try again](../screenshots/baseline/passkey-login.spec.ts-passkey-login-error-chromium-darwin.png)

![Hinweis auf einen Passkey, der keine Wallet speichern kann](../screenshots/baseline/passkey-login.spec.ts-passkey-login-prf-chromium-darwin.png)

Während der neue Passkey entsteht, zeigt zuerst die Wallet-Karte den gewählten Namen, darunter steht **Creating your wallet**.
Dein Browser bittet, den Passkey zu speichern. **Cancel** schliesst diese Ansicht, und die App öffnet danach keine Wallet. Die Abfrage des Browsers und die Anfrage an wallet-api laufen dabei weiter, ein Passkey und ein Konto können also trotzdem entstehen.

![Creating your wallet mit der Wallet-Karte, dem Hinweis zum Speichern des Passkeys und der Schaltfläche Cancel](../screenshots/baseline/passkey-login.spec.ts-passkey-login-creating-chromium-darwin.png)

Während der Vorbereitung einer Anmeldung siehst du die DFX-Ladeanimation. **Close** schliesst diese Ansicht, und die App öffnet danach keine Wallet, auch wenn die Anmeldung im Browser noch zu Ende läuft.

![DFX-Ladeanimation mit Status der Passkey-Anmeldung und der Schaltfläche Close](../screenshots/baseline/passkey-login.spec.ts-passkey-login-preparing-chromium-darwin.png)

Falls sich die Wallet mit dem gewählten Passkey nicht öffnen lässt, wähle **Log in** und bestätige den Passkey dieser Wallet.

![Hinweis bei fehlgeschlagener Passkey-Anmeldung mit der Schaltfläche Log in](../screenshots/baseline/passkey-login.spec.ts-passkey-login-failed-chromium-darwin.png)

Zeigt die Anmeldung eine Fehlerkarte, wählst du **Try again** für einen neuen Versuch oder **Create a new wallet**
für eine neue Wallet (Schalter `walletCreateOnError`, sein Wert je Umgebung steht in `src/config/features/`): Das führt in denselben
Willkommensschritt wie auf der Wahl, und **Back** bringt dich zur Fehlerkarte zurück. Nach einem fehlgeschlagenen Erstellen fehlt diese zweite Schaltfläche, weil **Try again** die Wallet
dort schon mit dem gewählten Namen erneut erstellt.

Nennt wallet-api ein Spark-Netz, das diese App nicht annimmt (einen unbekannten Wert oder das Testnetz in Production),
bricht die Anmeldung ab, statt ohne Lightning weiterzumachen: Es steht **The wallet service runs on a network this app
does not accept. The wallet was not opened.** mit **Try again**. Die Wallet wurde dann nicht geöffnet, und nichts
wurde abgeleitet, gelesen oder registriert. Das gilt auch, solange Lightning ausgeschaltet ist.

Wenn DFX zu einem Passkey keine Wallet findet, kannst du die Anmeldung wiederholen oder eine neue Wallet erstellen.

![Hinweis für einen Passkey ohne zugeordnete Wallet mit den Aktionen Try again und Create a new wallet](../screenshots/baseline/passkey-login.spec.ts-passkey-login-unknown-chromium-darwin.png)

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

### Zahlung stornieren

Diese Funktion steht hinter dem Schalter `walletBitcoinCancel` (sein Wert je Umgebung steht in `src/config/features/`) und braucht den Schalter `bitcoinCancel` von wallet-api. Eine eigene ausgehende Zahlung, die noch in keinem
Block ist, kannst du stornieren, wie in der DFX Bitcoin Wallet (BTC Taro): Die Wallet sendet eine neue Transaktion mit
höherer Netzwerkgebühr, die dieselben Coins ausgibt und den Betrag an deine eigene Wallet zurückzahlt (Replace-by-Fee).
Sobald sie bestätigt ist, kann die ursprüngliche Zahlung nicht mehr ankommen.

Ob eine Zahlung storniert werden kann, entscheidet wallet-api: nur dann steht unter **Outgoing payments** auf der
Startseite und auf der Transaktionsseite **Cancel payment**. wallet-api baut die Ersatz-Transaktion und berechnet ihre
Gebühr; das Gerät prüft nur, dass sie ausschliesslich an diese Wallet zurückzahlt, und signiert sie.
**Cancel this payment?** zeigt zuerst **Preparing the cancellation…**, dann **Refund to your wallet** (was
zurückkommt), **New network fee** und **Network fee paid so far**. **Cancel payment** signiert und sendet (**Sending the
cancellation…**), **Keep payment** schliesst die Prüfung sofort und gibt die vorbereitete Stornierung frei; ebenso,
wenn du die Seite verlässt. Bleibt das Einreichen ohne Antwort, steht **The cancellation may have been sent.** mit
**Try again**, das dieselbe signierte Stornierung noch einmal einreicht, nie eine neue. Lehnt wallet-api das Einreichen
ab, sprechen die Texte von der Stornierung, nie von der Zahlung, die ja gesendet ist: **The cancellation was not
sent. The payment is still waiting for confirmation.**, bei einer abgelaufenen Stornierung **This cancellation has
expired. Nothing was sent. Cancel payment prepares a new one.**

![Stornierung wird vorbereitet](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-preparing-chromium-linux.png)

![Stornierung wird gesendet](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-sending-chromium-linux.png)

![Von wallet-api abgelehntes Einreichen der Stornierung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-submit-refused-chromium-linux.png)

![Einreichen der Stornierung ohne klare Antwort, mit Try again](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-may-be-sent-chromium-linux.png)

![Vorläufig abgelehntes Einreichen der Stornierung, mit Try again](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-submit-retryable-chromium-linux.png)

![Abgelaufene Stornierung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-expired-chromium-linux.png)

Auf der Startseite steht eine Zahlung, deren Stornierung läuft, als **Cancelling…**, eine stornierte als
**Cancelled**; die Ersatz-Transaktion selbst steht nicht in der Liste.

![Startseite mit einer Zahlung, die storniert wird, und einer stornierten Zahlung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-home-outgoing-cancelling-chromium-linux.png)

![Startseite mit Cancel payment unter einer unbestätigten Zahlung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-home-outgoing-cancel-chromium-linux.png)

![Prüfung der Stornierung mit Rückzahlung und neuer Netzwerkgebühr](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-review-chromium-linux.png)

![Transaktionsseite nach dem Senden der Stornierung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-sent-chromium-linux.png)

Lehnt wallet-api ab, steht ihr Satz in der Prüfung, zum Beispiel **This payment is already confirmed and can no longer
be cancelled.**

![Abgelehnte Stornierung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-error-chromium-linux.png)

Danach zeigt die Transaktionsseite den Stand, den wallet-api meldet: die Stornierung wird gesendet oder wartet auf
Bestätigung (**Cancelling…**), die Zahlung ist storniert und der Betrag zurück (**Cancelled**), die Zahlung wurde zuerst
bestätigt und ist deshalb nicht storniert, oder das Netzwerk hat die Stornierung abgelehnt; dann bietet die Seite
**Cancel payment** erneut an.

![Stornierung wartet auf Bestätigung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-pending-chromium-linux.png)

![Stornierte Zahlung mit Rückzahlung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancelled-chromium-linux.png)

![Zahlung wurde vor der Stornierung bestätigt](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-confirmed-first-chromium-linux.png)

![Vom Netzwerk abgelehnte Stornierung](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-tx-cancel-failed-chromium-linux.png)

Ohne bisherige Transaktionen zeigt der Verlauf **No transactions yet.**

![Leerer Transaktionsverlauf](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-empty-chromium-darwin.png)

Wenn weitere Einträge gerade geladen werden, siehst du Platzhalter. Falls das Laden fehlschlägt, wähle **Try again**.

![Hinweis beim fehlgeschlagenen Laden weiterer Transaktionen und Schaltfläche Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-history-error-chromium-darwin.png)

### Zusammengeführter Verlauf mit Belegen

Mit dem Schalter `walletBusinessHistory` (sein Wert je Umgebung steht in `src/config/features/`) zeigt **History** den Verlauf, den
wallet-api zusammenführt: Käufe, Verkäufe, Tausche, Bankeinzahlungen, Auszahlungen aus dem Guthaben in EUR und CHF
(**Bank payout**) und die Blockchain-Transaktionen der Wallet. Ein Tausch steht als ein Eintrag mit beiden Beträgen da;
eine Bankeinzahlung, die DFX noch keinem Auftrag zuordnen konnte, heisst **Unassigned bank deposit**. Ist das DFX-Konto
nicht mit der Wallet verknüpft, enthält der Verlauf nur die Transaktionen der Wallet selbst, und ein Hinweis über der
Liste sagt das.

Die Verknüpfung entsteht einmal, bei der DFX-Anmeldung, die es ohnehin gibt: Meldest du dich mit dieser Wallet für einen
Kauf oder Verkauf bei DFX an, lässt die App DFX mit derselben Anmeldung einen Lesezugriff auf den Transaktionsverlauf
deines DFX-Kontos ausstellen und gibt nur diesen Zugriff an wallet-api weiter. Es gibt keine zweite Anmeldung und keine
eigene Zustimmungsseite; unter dem Hinweis einer nie verknüpften Wallet steht, wann und was verknüpft wird. Der Zugriff
kann kein Geld bewegen und dein Konto nicht ändern. Nimmt wallet-api den Zugriff nicht an, widerruft die App ihn sofort
wieder bei DFX. Wird die Verknüpfung gerade entfernt, ist sie entfernt oder hat DFX sie abgelehnt, sagt der Hinweis das,
und eine spätere Anmeldung stellt sie nicht von selbst wieder her. Wiederherstellungswörter, Schlüssel und Passwort
bleiben auf dem Gerät. Danach steht über der Liste, dass das DFX-Konto verknüpft ist.

Ausstehende, laufende und nicht zugeordnete Einträge sind gelb mit ihrem Zustand markiert; fehlgeschlagene und
zurückerstattete Einträge nennen ihren Zustand rot. Ein Kauf, Verkauf, Tausch oder eine Auszahlung, die fehlschlug oder
zurückkam, zeigt den Betrag, der bezahlt wurde; was zurückkam, steht auf ihrer Seite unter **Returned to you**. Eine
zurückerstattete Bankeinzahlung zeigt beide Beträge, die Einzahlung und die Rückzahlung an den Absender.

Unter der Liste lädt **Export for CoinTracking (CSV)** alle abgeschlossenen Einträge als CSV-Datei für CoinTracking.
**Export without the DFX account (CSV)** lässt die Käufe, Verkäufe, Tausche und Empfehlungsprämien weg, die der
CoinTracking-Export des DFX-Kontos schon enthält, damit nichts doppelt gezählt wird.

![Zusammengeführter Verlauf mit einem Tausch, einem ausstehenden Kauf, einer nicht zugeordneten Einzahlung und den CoinTracking-Exporten](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-business-history-chromium-linux.png)

Ein Eintrag öffnet seine eigene Seite mit Status, Zeiten, Beträgen, Gebühren, Kursen, Zahlungsart, DFX-Referenz und
den Blockchain-Transaktionen; bei einem Geschäft von DFX auch mit dem DFX-Status und seinem Grund, zum Beispiel
**KYC required**. **Download receipt (PDF)** lädt den Beleg in der Währung der Wallet und der Sprache der
Seite. Kann wallet-api keinen Beleg erstellen, nennt die Seite den Grund, zum Beispiel einen fehlenden Kurs.

![Seite eines Tauschs mit Gebühren, Kurs, Zeiten und beiden Blockchain-Transaktionen](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-business-detail-swap-chromium-linux.png)

Ein Eintrag des Guthabens in EUR und CHF nennt als DFX-Referenz die Auftragsnummer bei DFX und zeigt unter **Balance
movements** die Bewegungen des Guthabens, die zu ihm gehören, mit Art, Betrag und Buchungszeit; bei einer
zurückgekommenen Auszahlung zum Beispiel die Reservierung, die gesendete und die zurückgekommene Auszahlung.

![Seite einer zurückgekommenen Auszahlung mit dem Betrag, der zurückkam, der Auftragsnummer und den Bewegungen des Guthabens](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-business-detail-payout-returned-chromium-linux.png)

Die Seite einer zurückerstatteten Bankeinzahlung zeigt beide Beträge so, wie wallet-api sie nennt: die Einzahlung und
den Betrag, der an den Absender zurückging, mit dem DFX-Status und seinem Grund.

![Seite einer zurückerstatteten Bankeinzahlung mit der Einzahlung, der Rückzahlung an den Absender und dem DFX-Status](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-business-detail-deposit-returned-chromium-linux.png)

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

Die Kachel **Bank purchase** führt nach erfolgreicher DFX-Anmeldung zur Wallet-Seite **Buy** (/wallet/buy), als neuer
Eintrag im Verlauf: **Back** auf der Seite und **Zurück** im Browser führen wieder hierher. Die Seite gehört zur Wallet
(siehe [Kaufen und Verkaufen in der Wallet](#kaufen-und-verkaufen-in-der-wallet)). Sie bleibt in jedem Zustand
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

Lightning gibt es nur, wenn zwei Schalter an sind: der Schalter `walletSpark` der App (sein Wert je
Umgebung steht in `src/config/features/`) und die Familie `spark` in der Konfiguration von wallet-api
(`GET /v1/wallet/config`). Ist einer von beiden aus, zeigt die Wallet nichts davon, baut keine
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

Dasselbe gilt für die Spark-Operatoren: Das Paket hat sie je Netz fest eingebaut, und das Gerät verschlüsselt
Schlüsselanteile nur an sie. Die Operatoren des lokalen Full-Stack-Tests entstehen erst in diesem Lauf, deshalb nennt
sie nur die lokale wallet-api (`sparkLocalOperators: { threshold, operators: [{ id, identifier, identityPublicKey }] }`
in `GET /v1/wallet/config`), und die Spark-Sitzung arbeitet dann mit ihnen. Auch hier entscheidet das Paket: Es nimmt
die genannten Operatoren nur in einem lokalen Build (`loc`) auf Regtest an und lehnt sie in jedem anderen Build, auf
Mainnet und bei fehlerhaften Angaben ab; die Wallet baut dann keine Spark-Sitzung auf, schickt nichts und zeigt **Lightning
could not be started for this wallet.** Ohne das Feld gelten die fest eingebauten Operatoren.

Auf **Receive** steht neben Bitcoin die Wahl **Lightning**. Sie bietet **Lightning invoice** und **Spark address**:

- **Lightning invoice**: Betrag in Sats und Beschreibung sind freiwillig. **Create invoice** bleibt deaktiviert,
  solange der Betrag keine ganze Zahl ist; ob ein Betrag empfangen werden kann, entscheidet wallet-api. Hat wallet-api
  einen Preis der Anzeigewährung (`GET /v1/wallet/prices`), steht über dem Feld die Wahl **sats** oder die Währung
  (wie beim Senden); ein Betrag in der Währung geht so, wie er getippt ist, als `amountFiat` an wallet-api, die ihn mit
  ihrem aktuellen Preis einmal in Sats umrechnet. Das Gerät zeigt die Rechnung nur, wenn die Antwort den getippten
  Betrag, einen Preis dieser Währung und dazu passende Sats nennt und die Rechnung genau diese Sats verlangt; die
  Rechnung zeigt dann die Sats, den Betrag und **1 BTC = …**. Die App rechnet nichts um. Während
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
- **Lightning address** (Schalter `walletLightningAddress`, an in dev und loc, aus in stg und prd): die eigene
  Lightning-Adresse der Wallet nach dem offiziellen Entwurf von DFX (wallet-api `docs/lightning-address.md`,
  DFXswiss/wallet-api#199; das Paket mit DFXswiss/packages#363; beides noch nicht gemergt). Der Name sind 16
  Hex-Zeichen, die das Gerät aus dem Identitätsschlüssel ableitet, die Domain ist in Production `dfx.swiss`; man wählt
  und ändert ihn nicht, und eine Wiederherstellung mit demselben Passkey bringt dieselbe Adresse zurück. Die App zeigt
  nur, was die Spark-Sitzung des Geräts antwortet (`lightningAddress()`), und fragt sie, sobald die Sitzung läuft:
  registriert als QR-Code mit **Copy address** und **Share** und dem Hinweis **Anyone can pay this address, also while
  your wallet is closed. The payment arrives when you next open it.**; solange wallet-api sie einrichtet **Your
  Lightning address is being set up.** ohne Namen; sonst **Your Lightning address is not available right now.** (der
  Code nur im Attribut für die Diagnose, auch `address-mismatch`, wenn die registrierte Adresse nicht der eigenen
  Ableitung entspricht, und `read-failed`, wenn die Sitzung nicht antwortete). Antwortet die Sitzung `off` (keine
  Domain in dieser Umgebung, heute alles ausser Production, oder das Feature `lightningAddress` von wallet-api aus),
  fehlt die Wahl; war sie gewählt, steht wieder die Rechnung da. Die Registrierung selbst signiert das Gerät für
  wallet-api ohne Zutun des Benutzers (eine Nachricht `breez-lnurl:v2`, keine Zahlung); die App ist daran nicht
  beteiligt.

![Receive mit der eigenen Lightning-Adresse als QR-Code](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-spark-receive-lightning-address-chromium-darwin.png)

![Die Lightning-Adresse wird eingerichtet](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-spark-receive-lightning-address-pending-chromium-darwin.png)

![Die Lightning-Adresse ist nicht verfügbar](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-spark-receive-lightning-address-failed-chromium-darwin.png)

Über beiden steht die Zeile **Lightning (Spark)** mit dem Guthaben. Die Wallet liest es alle 15 Sekunden neu: eine
eingegangene Zahlung zeigt sich dort, sobald wallet-api sie im Guthaben führt; eine Zahlung an die Spark-Adresse
zeigt sich dort und in der Liste der Lightning-Zahlungen (unten). Läuft die Sitzung nicht, zeigt die Wahl
**Lightning** nur diese Zeile mit dem Grund. Das Bezahlen über Lightning steht unter «Zielprüfung und Lightning».

### Lightning-Zahlungen im Verlauf

Zeigt **History** den zusammengeführten Verlauf von wallet-api (`GET /v1/wallet/history`, Schalter
`walletBusinessHistory`), stehen die Lightning- und Spark-Zahlungen darin, in derselben Liste wie Käufe, Verkäufe und
Bitcoin-Transaktionen, zeitlich geordnet von wallet-api: als **Received** oder **Sent** mit dem Betrag in BTC
(`Spark:BTC`). Ihre Detailseite zeigt dazu **Payment** (**Lightning** oder **Spark**), **Description**, **Lightning
invoice** und **Spark address**, soweit wallet-api sie nennt (`spark` der Antwort); eine fehlgeschlagene Zahlung zeigt
keinen Betrag. Die App führt nichts zusammen. Der eigene Abschnitt **Lightning payments** steht dann nicht da.

Zeigt **History** den Bitcoin-Verlauf (der zusammengeführte Verlauf ist aus oder nicht erreichbar), stehen empfangene
und gesendete Lightning-Zahlungen unter dieser Liste im eigenen Abschnitt **Lightning payments** (Entscheid vom
14.12.2026). Die Liste kommt allein von wallet-api
(`GET /v1/wallet/spark/payments`, gelesen vom Wallet-Paket: `payments` und `loadMorePayments()`), neueste zuerst; die
App zeigt jeden Eintrag so, wie wallet-api ihn nennt, leitet nichts ab, sortiert und mischt nichts und hält im Browser
nichts fest. Deshalb ist es ein eigener Abschnitt: Eine gemeinsame, zeitlich geordnete Liste mit den
Bitcoin-Einträgen müsste die App selbst zusammenführen, und diese Logik gehört zu wallet-api.

Jeder Eintrag zeigt die Richtung (**Received** oder **Sent**), die Gegenseite (die Beschreibung der Rechnung, sonst
die gekürzte Rechnung oder Spark-Adresse), die Zeit, den Status (**Pending**, **Completed** oder **Failed**), den
Betrag und die Gebühr in Sats. Ein Eintrag öffnet seine Detailansicht **Lightning payment** mit Status, Betrag,
Gebühr, Datum, Art (Lightning oder Spark), Beschreibung und der ganzen Rechnung oder Spark-Adresse, die **Copy
invoice** bzw. **Copy address** kopiert; was wallet-api nicht nennt, fehlt. Die Ansicht zeigt den Eintrag der Liste,
wie er gerade ist: Aus **Pending** wird **Completed**, sobald wallet-api das meldet.

Vor der ersten Antwort steht **Loading the Lightning payments…**, ohne Zahlungen **No Lightning payments yet.** Schlägt
das Lesen fehl, steht **The Lightning payments could not be updated.** mit **Try again** über den zuletzt gelesenen
Einträgen. Kann wallet-api ältere Zahlungen haben, lädt **Show more** die nächste Seite (**Loading…**, solange sie
lädt). Läuft die Spark-Sitzung nicht und wurde noch nichts gelesen, fehlt der Abschnitt; die Zeile **Lightning
(Spark)** nennt dann den Grund. Die Bilder heissen `passkey-spark-history-*`.

Die Bilder dieser Zustände (`passkey-spark-home-*`, `passkey-spark-receive-*` unter «Passkey-Wallet: alle Zustände»)
entstehen mit einer festen Spark-Sitzung des Handbuchs, nicht mit einer Sitzung des Geräts.

## Bitcoin senden oder auf das Bankkonto verkaufen

Wähle **Send**. Die Seite öffnet direkt die Kamera mit dem Hinweis **Point the camera at a Bitcoin QR code**.
Darunter stehen genau vier Kacheln in einer Reihe: **Paste**, **Enter**, **Contacts** und **To bank**.
**Contacts** ist sichtbar und immer deaktiviert. **Back** in der Kopfzeile führt zur Wallet-Startseite zurück.

**To bank** öffnet nach der DFX-Anmeldung die Wallet-Seite **Sell** (/wallet/sell) als neuen Eintrag im Verlauf;
bezahlt wird der Verkauf über dieselbe Zahlungsstrecke wie ein Senden aus der Wallet. Einen Tausch bietet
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

Jeder Browser mit Kamera scannt: mit seinem eigenen `BarcodeDetector`, wo dieser QR-Codes liest (Chromium auf
Android, ChromeOS und macOS), sonst mit dem QR-Decoder der App (jsQR; Safari, Firefox, Chrome unter Windows und
Linux, Webviews). Beide lesen die Bilder der Kamera nur auf dem Gerät.

Kann die Seite gar keine Kamera öffnen, sagt die Fläche warum, ohne Schaltfläche **Allow camera**; die vier Kacheln
bleiben darunter:

- Die Seite läuft ohne sichere Verbindung (HTTP): **QR scanning needs a secure connection (HTTPS). Paste or enter
  the address below.**
- Das Gerät hat keine Kamera: **No camera was found. Paste or enter the address below.**
- Der Browser oder die Webview gibt Seiten keinen Zugriff auf die Kamera: **QR scanning is not available in this
  browser.**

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
  comes from the scanned or pasted code.**, bis du den Betrag änderst. Kann die Wallet auch Lightning bezahlen, steht
  unter der Adresse **Bitcoin (on-chain)** mit **This payment goes to the Bitcoin network, not over Lightning.**, damit
  niemand eine Bitcoin-Zahlung für eine Lightning-Zahlung hält; eine Wallet ohne Lightning zahlt ohnehin nur so.
- Hat ein BIP-21-Link einen `lightning=`-Teil, den die Wallet nicht bezahlt (abgelaufene Rechnung, anderes Netz, ein
  Server, der nicht auf der Liste steht, ein nicht unterstützter oder nicht lesbarer Teil), nennt wallet-api die
  Bitcoin-Adresse des Links als Ersatz (`fallback` mit dem Grund, Entscheid G1 vom 17.12.2026). Die Wallet zahlt dann
  nie stillschweigend on-chain: Statt **Bitcoin (on-chain)** steht beim Betrag **On-chain, not Lightning** mit dem
  Grund (etwa **The Lightning invoice of this code has expired.**) und **This payment goes to the Bitcoin address of the
  code, on-chain. Check the on-chain network fee before you confirm.**; die Prüfung zeigt die On-Chain-Netzwerkgebühr
  und noch einmal **On-chain, not Lightning** mit dem Grund. Einen Grund, den die App nicht kennt, zeigt sie als
  **The wallet cannot pay the Lightning part of this code.**

![Betrag einer Ersatzzahlung an die Bitcoin-Adresse eines Codes, mit «On-chain, not Lightning» und dem Grund](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-send-fallback-amount-chromium-darwin.png)

![Prüfung derselben Zahlung mit Netzwerkgebühr und dem Hinweis «On-chain, not Lightning»](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-send-fallback-review-chromium-darwin.png)

- Nennt wallet-api eine Lightning-Rechnung oder eine Spark-Adresse, öffnet sich die Lightning-Zahlung. Dasselbe gilt
  für ein LNURL-pay, eine Lightning-Adresse, einen OpenCryptoPay-Zahlungslink und einen BIP-21-Link mit
  `lightning=` (Rechnung, LNURL oder Lightning-Adresse; wallet-api nennt dann zuerst Lightning, sonst die Bitcoin-Adresse
  des Links), sobald wallet-api sie erkennt (nur, solange wallet-api ihren Lookup `walletLookups.lnurl` eingeschaltet hat). Sie braucht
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

Unter der vorbereiteten Zahlung steht **This fee is binding: if the payment would cost more after you confirm,
nothing is sent.** Die gezeigte Gebühr ist verbindlich (Entscheid Q5 vom 14.12.2026): Das Paket signiert nur genau
Betrag und Gebühr, die du bestätigt hast.

Eine Lightning-Wallet hält ihre Sats in Leaves fester Werte. Passen sie nicht zu Betrag und Gebühr, tauscht die
Wallet zuerst Leaves mit dem Dienstleister, der denselben Wert in den Beträgen zurückschickt, die die Zahlung braucht.
Die vorbereitete Zahlung zeigt diesen Tausch vor der Bestätigung: **Exchanged first** mit dem Wert in Sats (und, solange
der Schalter `walletFiatValues` an ist und wallet-api einen Wert nennt, in der Anzeigewährung, berechnet von wallet-api),
darunter **Before this payment, … sats of your Lightning balance are exchanged with the service provider, …** und die
Grenze **At most 1,000,000 sats can be exchanged for one payment. A payment that needs more cannot be made; try a
smaller amount.** Mit deiner Bestätigung vertraust du dem Dienstleister diesen Wert an; Gesamtbetrag und Gebühr
bleiben die der Zahlung. Nach **Confirm and send** läuft der Tausch, und es steht **Exchanging sats with the service
provider…**; das Paket nach dem Tausch signiert das Gerät ohne zweite Frage, wenn Betrag und Gebühr die bestätigten
sind. Bräuchte die Zahlung einen Tausch über 1’000’000 Sats (Entscheid vom 15.12.2026), lehnt das Gerät sie ab, bevor
du gefragt wirst, und es steht **This payment cannot be made right now: the wallet would have to exchange more than
1,000,000 sats with the service provider in one step. Try a smaller amount.** Dieselbe Zahlung bräuchte denselben
Tausch wieder, darum fehlt **Try again**; **Back** führt zum Betrag zurück. Ist das Paket nach dem Tausch nicht die
bestätigte Zahlung, wird nichts signiert: **The payment no longer matches what you confirmed. Nothing was sent. Please
start the payment again.** mit **Show the new offer**.

Am Ende steht der Status von wallet-api: **Payment sent** für eine bezahlte Zahlung; **The payment failed. Nothing
was sent.**, **The payment was refused. Nothing was sent.** oder **The payment expired. Nothing was sent.** mit **New
payment**; oder **The result of this payment is not known yet. Do not pay it again.** mit **Check again**, solange
wallet-api den Ausgang nicht kennt oder die Zahlung noch unterwegs ist. In diesem Fall bietet die Seite keine neue
Zahlung an. Endet eine Zahlung ohne Zahlung mit einem Code von wallet-api, steht unter dem Status sein Satz, nie der
Code: für den Tausch über der Grenze (`swap-cap`) der Satz der Grenze oben; **The exchange with the service provider
was larger than this payment needs. …** (`swap-not-minimal`); **The payment no longer matches what you confirmed. …**
(`swap-changed`); **After the exchange with the service provider your balance still did not fit this payment. …**
(`swap-incomplete`); **The exchange with the service provider was interrupted. The payment was not sent. Your balance
may show less until the next update.** (`swap-interrupted`); **Your wallet could not check what it was asked to sign.
…** (`sign-context`); **The prepared payment does not match your request. Nothing was signed.** (`package-value`);
**Your wallet refused a signature it does not give. …** (`signer-refused`, aus den Ablehnungen `never-signed`,
`renew-context` und `renew-job` des Signers von wallet-api); **This amount is too large to send in one payment. …**
(`leaf-limit`, `answer-too-large`). Scheitert die Anfrage selbst, steht **The payment could not be completed** mit dem Satz von wallet-api;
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
Adresse und **Change**. Ohne den Schalter `walletBtcAmount` (sein Wert je Umgebung steht in `src/config/features/`) steht der Betrag in
Sats. Darunter steht keine Fiat-Zeile, ausser mit dem Schalter `walletFiatValues` (unten). Ist das Bitcoin-Guthaben von wallet-api bekannt, steht **Available … sats**,
derselbe Wert wie auf der Startseite. Die Zahl im Feld beginnt bei 48 px und wird in Zweierschritten verkleinert,
bis die Ziffern in das Feld passen, mindestens auf 16 px. Die Einheit **sats** liegt rechts im Feld.

Mit dem Schalter `walletBtcAmount` (auf den Bildern: die Bilder entstehen mit dem Testschaltersatz `src/config/features/test.json`, in dem jeder Schalter an ist) gibst du den Betrag in BTC oder
in Sats ein. Rechts im Feld steht eine Schaltfläche mit der aktiven Einheit, **BTC** oder **sats**; für Screenreader
heisst sie **BTC, switch to sats** bzw. **sats, switch to BTC**. Zu Beginn gilt BTC, die Tastatur des Telefons zeigt
dann Ziffern mit Dezimaltrennzeichen, bei Sats nur Ziffern. Das Feld heisst **Amount (BTC)** bzw. **Amount
(sats)**. In BTC gelten Ziffern mit höchstens einem Dezimaltrennzeichen und höchstens 8 Nachkommastellen, auch
`.5`. Der Punkt gilt immer, das Komma nur als Dezimaltrennzeichen und nur, wenn die Sprache der App oder eine der
Sprachen des Browsers (`navigator.languages`) es so schreibt (etwa Deutsch, Französisch, Italienisch): die Tastatur
eines Telefons zeigt das Trennzeichen der Region des Geräts, nicht das der App, so dass eine App auf Englisch auf
einem deutsch eingestellten iPhone nur `,` anbietet. Die App selbst schreibt umgerechnete und angezeigte Beträge mit
dem Trennzeichen ihrer Sprache. Tausendertrennzeichen, Vorzeichen, Exponenten und Buchstaben sind kein Betrag; dann bleibt
**Continue** deaktiviert. Die App rundet und kürzt nichts: `0.123456789` bleibt im Feld und bleibt ungültig. Die
Umrechnung in Sats rechnet nur mit den Ziffern, nie mit Gleitkommazahlen (`0.0015` BTC sind `150000` Sats,
`0.00000001` ist `1`). Ein Wechsel der Einheit rechnet den Text genau um (Sats in BTC ohne Nullen am Ende, BTC in
ganze Sats); ein leeres Feld bleibt leer, ein Text, der in der alten Einheit kein Betrag ist, wird geleert, weil er in
der neuen Einheit einen anderen Betrag meinen würde. **Available …** steht in der aktiven Einheit, in BTC genau, etwa
**Available 0.0015 BTC**, mit dem Dezimaltrennzeichen der Sprache. Die Zahl im Feld lässt links und rechts den Platz
der Schaltfläche frei und wird wie oben verkleinert, bevor sie die Schaltfläche erreicht. Passt sie auch mit 16 px
nicht (etwa 21 Ziffern auf einem Telefon), gibt das Feld den Platz links auf: die Ziffern reichen dann vom linken
Rand (12 px wie ohne Schaltfläche) bis vor die Schaltfläche und laufen nie unter sie. Bei **Send everything** steht
statt des Felds der Satz unten, ohne Schaltfläche; die Einheit bleibt für **Available …**, die Prüfung und den
Abschluss. wallet-api bekommt in beiden Einheiten nur die ganzen Sats (oder `max`), nie die Einheit; die App sammelt
damit nur deine Eingabe, und ob der Betrag bezahlt werden kann, entscheidet weiter wallet-api.

**Send everything** ist eine einfache Schaltfläche. Sie setzt den Modus und zeigt **The network fee is taken
from the amount.** statt einer Zahl, in einem Kasten von der Grösse des Betragsfelds und auf höchstens zwei
Zeilen. **Continue** bleibt deaktiviert, bis der Betrag eine ganze Zahl ist (in BTC: ein Betrag wie oben)
oder alles gesendet wird. Ob ein Betrag bezahlt werden kann (0, Staub, mehr als das Guthaben), entscheidet
wallet-api: die App prüft das nicht selbst und zeigt die Antwort von wallet-api.

![Leere Betragsseite am Desktop mit Available und deaktiviertem Continue](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-empty-chromium-darwin.png)

![Leere Betragsseite auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-empty-chromium-darwin.png)

![Betragsseite am Desktop mit 0.00015 BTC](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-chromium-darwin.png)

![Betragsseite auf dem Telefon mit 0.00015 BTC](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-chromium-darwin.png)

![Betragsseite bei 390×667 mit 0.00015 BTC](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-h667-chromium-darwin.png)

![Betragsseite bei 390×560 mit 0.00015 BTC](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-h560-chromium-darwin.png)

![Betragsfeld am Desktop mit 21 Ziffern in Sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-amount-21-chromium-darwin.png)

![Betragsfeld auf dem Telefon mit 21 Ziffern in Sats](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-amount-21-chromium-darwin.png)

![Betragsseite am Desktop mit The network fee is taken from the amount](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-all-chromium-darwin.png)

![Betragsseite auf dem Telefon mit The network fee is taken from the amount](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-all-chromium-darwin.png)

Mit dem Schalter `walletFiatValues` (sein Wert je Umgebung steht in `src/config/features/`) steht unter dem Feld
der Wert des Betrags in der Anzeigewährung (Settings → Display: CHF, EUR oder USD), etwa **≈ CHF 108.77**, im
selben Format wie die übrigen Geldbeträge der Wallet. Den Wert berechnet wallet-api aus den Sats und ihrem
gespeicherten Kurs (`GET /v1/wallet/prices/btc/value`, ihre Funktion `fiatValues`); die App rechnet nichts um.
Sie fragt erst 300 ms nach der letzten Eingabe und nur für einen gültigen Betrag, immer mit seinen ganzen Sats (ein
Betrag in BTC genau umgerechnet, wie oben); welche Beträge wallet-api
bewertet (etwa höchstens 21 Millionen BTC), entscheidet wallet-api. Eine Antwort zu einem älteren Betrag zeigt sie
nicht. Die Zeile steht zentriert unter dem Feld, der Testwert-Hinweis darunter. Bei leerem oder ungültigem Betrag,
mit **Send everything** und wenn wallet-api keinen Wert liefert (Funktion aus, kein Kurs, Ablehnung, Fehler), steht
dort nichts, auch keine Fehlermeldung. Ein veralteter Kurs
(`stale`) wird nicht eigens markiert: das Zeichen **≈** zeigt, dass der Wert nur ungefähr ist, und bezahlt wird in
Sats. Ohne den Schalter sieht der Schritt aus wie oben, und die App fragt wallet-api nach keinem Wert.

Die App nennt wallet-api dabei die Blockchain der Wallet (dieselbe wie für Gebühren und Vorbereitung). Antwortet
wallet-api mit `testValue` (Münzen eines Testnetzes, `BitcoinTestnet4` oder `BitcoinRegtest`, zum Bitcoin-Kurs
bewertet), steht unter dem Wert derselbe Hinweis wie auf der Wallet-Karte: **Test value at the Bitcoin price**. Das
gilt auch für **Check the payment** und **Payment sent** (`testValue` in `fiat` der Vorbereitung). Ob ein Wert ein
Testwert ist, entscheidet wallet-api, nicht die App nach dem Namen der Blockchain.

![Betragsseite mit dem Wert in CHF](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-send-amount-fiat-chromium-linux.png)

Lehnt wallet-api den Betrag ab (zum Beispiel `InsufficientFunds` oder `AmountInvalid`), zeigt **Check the
payment** den Hinweis **The payment could not be prepared** mit dem Satz von wallet-api (`userMessage`), etwa
**Your balance is not enough for this amount and the network fee.** Einen Code zeigt die App nie; eine Antwort ohne Satz zeigt den allgemeinen Text. Nennt
wallet-api die Ablehnung endgültig (`retryable: false`, wie bei `InsufficientFunds` und `AmountInvalid`), stehen dort
weder **Nothing was sent. Try again.** noch **Try again**, nur **Back**: dieselbe Anfrage kann nicht gelingen, der Satz
von wallet-api sagt, was zu tun ist. **Back** führt zum Betrag zurück, der eingegebene Betrag bleibt im Feld, in
der Einheit, in der du ihn eingegeben hast. Eine
Prüfung gegen das Guthaben im Client und eine Höchstzahl gibt es nicht.

![Desktop: wallet-api lehnt den Betrag ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-error-chromium-darwin.png)

![Telefon: wallet-api lehnt den Betrag ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-insufficient-funds-chromium-darwin.png)

### Zahlung prüfen

**Check the payment**. **Back** in der Kopfzeile und die Schaltfläche **Back** führen zum Betrag zurück, mit
deinem Text und deiner Einheit. Der Betrag ist die grosse Zahl, ohne Fiat (mit dem Schalter `walletFiatValues` siehe
unten): in Sats, mit dem Schalter
`walletBtcAmount` in der Einheit, die du beim Betrag gewählt hast (in BTC genau aus den Sats von wallet-api, etwa
**0.00015 BTC**; nennt wallet-api keine ganze Zahl von Sats, steht ihr Wert in Sats). **Network fee** ist die Wahl **Fast**, **Normal** und **Slow**
mit dem sat/vB von wallet-api. Darunter stehen **To** (die gruppierte volle Adresse; bei einer
Viewport-Höhe von 700 px oder weniger ersetzt die Kurzform sie; der zugängliche Name bleibt die volle
Adresse) und **Network fee** in Sats, so wie wallet-api sie zurückgibt; eine Summe rechnet die App nicht selbst aus.
Die Schaltflächen sind **Back** und **Confirm and send**.

Mit dem Schalter `walletFiatValues` steht unter dem grossen Betrag sein Wert in der Anzeigewährung, und unter der
Netzwerkgebühr in Sats deren Wert, etwa **≈ CHF 108.77** und **≈ CHF 0.32**. Beide Werte kommen aus `fiat` der
Antwort von wallet-api auf die Vorbereitung; die App fragt dafür nichts nach. Fehlt `fiat` oder darin die
Anzeigewährung, steht die Prüfung ohne Werte da, wie ohne den Schalter. Die Werte sind nur Anzeige: geprüft und
signiert werden die Sats der PSBT. Meldet wallet-api `testValue`, steht unter dem Wert des Betrags **Test value at the
Bitcoin price** (siehe «Betrag»). Das gilt für jede Wahl der Netzwerkgebühr, auch für **Custom**: nach **Apply**
stammen beide Werte aus der neuen Vorbereitung mit diesem Satz.

![Zahlungsprüfung mit den Werten von Betrag und Netzwerkgebühr in CHF](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-send-review-fiat-chromium-linux.png)

![Zahlungsprüfung am Desktop mit Normal, 0.00015 BTC und 141 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-chromium-darwin.png)

![Zahlungsprüfung bei 390×667 mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-h667-chromium-darwin.png)

![Zahlungsprüfung bei 390×560 mit Normal](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-h560-chromium-darwin.png)

![Zahlungsprüfung am Desktop mit Fast und 213 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-fast-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Fast](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-fast-chromium-darwin.png)

![Zahlungsprüfung am Desktop mit Slow und 71 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-slow-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Slow](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-slow-chromium-darwin.png)

Mit dem Schalter `walletCustomFee` (sein Wert je Umgebung steht in `src/config/features/`) hat **Network fee** eine
vierte Wahl, **Custom**. Sie öffnet das Feld **Fee rate (sat/vB)** für eine ganze Zahl (nur Ziffern; die App prüft
keine Grenze) mit **Apply**; der Bereich von wallet-api steht rechtsbündig in der Zeile der Beschriftung über dem
Feld, zum Beispiel **1 to 15 sat/vB** (die Grenzen aus `custom` von `GET fees`, nur wenn wallet-api sie nennt).
**Apply** bereitet die Zahlung mit dieser Rate neu vor,
wie ein Wechsel der Gebühr; danach steht die Rate unter **Custom** und **Network fee** in Sats, so wie wallet-api und
das SDK sie zurückgeben. Solange **Custom** offen ist und die Zahlung die Zahl im Feld noch nicht hat (noch kein
**Apply**, oder eine andere Zahl als die übernommene), zeigt die Prüfung noch die Zahlung der vorigen Rate: dann ist
**Confirm and send** deaktiviert, und unter dem Feld steht **Apply the fee rate to update the payment.** (die
Beschreibung der Schaltfläche). **Back** zum Betrag und wieder weiter behält die eigene Rate. Ohne den Schalter bleibt die
Wahl Fast, Normal und Slow wie bisher.

![Zahlungsprüfung am Desktop mit Custom und dem Feld für die Gebührenrate](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-custom-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Custom](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-custom-chromium-darwin.png)

![Zahlungsprüfung am Desktop mit 12 sat/vB und 1692 sats Netzwerkgebühr](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-custom-applied-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit 12 sat/vB](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-custom-applied-chromium-darwin.png)

Lehnt wallet-api die Rate ab (ausserhalb der Grenzen, `FeeRateOutOfRange`), steht **The payment could not be
prepared** mit dem Satz von wallet-api, ohne **Try again**, weil wallet-api die Ablehnung endgültig nennt. Die Wahl
der Gebühr bleibt mit dem Feld und der abgelehnten Zahl stehen, damit eine andere Rate oder Fast, Normal oder Slow
gleich gewählt werden kann.

![Desktop: wallet-api lehnt die eigene Gebührenrate ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-custom-refused-chromium-darwin.png)

![Telefon: wallet-api lehnt die eigene Gebührenrate ab](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-custom-refused-chromium-darwin.png)

Während die bestätigte Zahlung gesendet wird, ist die Schaltfläche **Sending…** und deaktiviert.

![Zahlungsprüfung am Desktop mit Sending…](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-sending-chromium-darwin.png)

![Zahlungsprüfung auf dem Telefon mit Sending…](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-sending-chromium-darwin.png)

Schlägt die Vorbereitung fehl, bevor du bestätigst, und nennt wallet-api die Ablehnung nicht endgültig (eine
wiederholbare Ablehnung wie `AccountSyncPending`, eine fehlende Antwort oder ein Fehler des Geräts), steht **The
payment could not be prepared** mit **Nothing was sent. Try again.** und der Schaltfläche **Try again**. Das gilt auch nach einem Wechsel der Gebühr oder
einem geänderten Betrag: Betrag und Gebühr der vorherigen Prüfung stehen dann nicht mehr da. Der Grund steht
darunter als eigener verständlicher Satz (der Satz von wallet-api oder der Satz zum Fehlercode), ausser
**Something went wrong. Your bitcoin is safe. Please try again.**, das den Hinweis nur wiederholen würde.

![Vorbereitung fehlgeschlagen am Desktop mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-review-error-chromium-darwin.png)

![Vorbereitung fehlgeschlagen auf dem Telefon mit Try again](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-review-error-chromium-darwin.png)

Schlägt es nach der Bestätigung fehl, bevor die signierte Zahlung eingereicht ist, ist der Satz zum Fehler der
Titel, nie die technische Meldung. Es gibt keinen Hinweis und kein **Try again**. **Back** führt zum Betrag zurück.

![Fehler nach der Bestätigung am Desktop](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-confirmed-error-chromium-darwin.png)

![Fehler nach der Bestätigung auf dem Telefon](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-confirmed-error-chromium-darwin.png)

Schlägt das Einreichen der signierten Zahlung fehl, zeigt die Seite die Antwort von wallet-api und entscheidet
nichts selbst nach einem Code. Bei `submit-unknown` (der Ausgang ist offen) steht **The payment may have been sent.**
mit **Try again submits this same payment again.** Lehnt wallet-api ab, steht ihr Satz für dich (`userMessage`),
zum Beispiel **Another payment from your account is still being sent. Please wait until it is sent or has failed.**;
eine Ablehnung ohne diesen Satz zeigt **The payment was refused.** mit dem Satz zum Grund der Ablehnung
darunter, wenn es dafür einen gibt. Einen Code zeigt die Seite nie. **Try again** gibt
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

![submit-refused am Desktop ohne Satz von wallet-api, mit dem Grund der Ablehnung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-submit-refused-reason-chromium-darwin.png)

![submit-refused auf dem Telefon ohne Satz von wallet-api, mit dem Grund der Ablehnung](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-submit-refused-reason-chromium-darwin.png)

### Zahlungsbestätigung

**Payment sent**, der Betrag in Sats (mit dem Schalter `walletBtcAmount` in der Einheit, die du beim Betrag gewählt
hast, wie auf der Prüfung), **To** mit der kurzen Adresse, **Status** **Waiting for confirmation**,
**Transaction** mit der kurzen Kennung und dem Kopier-Symbol, in derselben grauen Gruppe wie die Fakten der
Zahlungsprüfung. Das Symbol heisst für Screenreader **Copy transaction ID**, nach dem Kopieren **Copied**. **Done** führt zur
Wallet-Startseite zurück. Die Kopfzeile mit **Back** ist auf diesem Schritt nicht da. War die Zahlung schon
abgeschickt, bleibt der Satz **This payment was already submitted.**

![Desktop mit Payment sent, kurzer Kennung und Done](../screenshots/baseline/passkey-wallet.spec.ts-passkey-desk-send-done-chromium-darwin.png)

![Telefon mit Payment sent, kurzer Kennung und Done](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-chromium-darwin.png)

![Payment sent bei 390×667](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-h667-chromium-darwin.png)

![Payment sent bei 390×560](../screenshots/baseline/passkey-wallet.spec.ts-passkey-phone-send-done-h560-chromium-darwin.png)

Mit dem Schalter `walletFiatValues` steht unter dem Betrag sein Wert in der Anzeigewährung aus derselben Antwort der
Vorbereitung wie bei **Check the payment**, bei einem Testwert mit **Test value at the Bitcoin price**.

![Payment sent mit dem Wert in CHF](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-send-done-fiat-chromium-linux.png)

Während die eigene Anfrage dieses Tabs für eine bestätigte Zahlung läuft, bleiben auf der Startseite **Settings**,
**Receive** und **Send** gesperrt. **Bank purchase** und **To bank** sind dann ebenfalls deaktiviert; ein Verkauf an
die Bank wird in dieser Zeit mit dem Satz abgelehnt, den wallet-api dafür verwendet. Danach entscheidet wallet-api. Ein Swap wird mit der
Passkey-Wallet nicht bezahlt.

## Kaufen und Verkaufen in der Wallet

Diese Seiten stehen hinter dem Schalter `walletTradePages` (sein Wert je Umgebung steht in `src/config/features/`).
Solange er aus ist, führen **Bank purchase** und **To bank** wie bisher nach der DFX-Anmeldung auf /buy bzw. /sell der
App, und /wallet/buy und /wallet/sell ersetzen sich nach ihrer Anmeldung durch diese Seiten.

**Buy** (/wallet/buy) und **Sell** (/wallet/sell) sind eigene Seiten der Wallet, mit der Kopfzeile der Wallet und
**Back** zu **Receive** bzw. **Send**; Kauf und Verkauf selbst führen nicht in die DFX-App. Ausnahmen sind die Wege,
die das Formular der App auch hat: Hinweise auf eine nötige Identifizierung (KYC) und fehlende Personendaten führen
auf die KYC- bzw. Profilseite der App, ebenso die persönliche IBAN beim Kauf, eine abgelaufene DFX-Anmeldung,
«I am already verified with DFX» (/link), die Support-Anfrage aus einem Kursfehler und beim Hinzufügen einer IBAN
sowie /connect beim Hinzufügen einer IBAN.
Inhaltlich sind es dieselben Formulare wie unter /buy und /sell der App (Betrag, Währung, Wechselkurs und Gebühren,
beim Verkauf die IBAN), mit einem Unterschied: Die Seiten zeigen keine Blockchain-Adresse und fragen nach keiner.

- **Buy** bietet nur die Assets der Blockchain des Wallet-Netzes an (Bitcoin; auf einem Regtest-Host Bitcoin Regtest). Die
  Wallet meldet sich mit ihrer eigenen
  DFX-Anmeldeadresse bei DFX an; an diese Adresse zahlt DFX den Kauf aus. Es gibt keine Adressauswahl und keine
  Empfangsadresse im Bild. Die Seite zeigt die Bankangaben für die Überweisung wie in der App; **Close** auf dem
  Abschluss führt zurück zur Wallet-Startseite.
- **Sell** zeigt keine Einzahlungsadresse und keinen QR-Code. Statt der Adresse steht dort, dass die Wallet den Betrag
  nach der Bestätigung selbst an DFX sendet und DFX den Erlös auf die gewählte IBAN auszahlt. **Complete transaction in
  your wallet** zahlt aus der Wallet über dieselbe Zahlungsstrecke wie ein Senden. Die IBAN-Auswahl öffnet sich als
  Dialog, den ein Klick daneben oder Escape schliesst. Schlägt die Zahlung fehl, steht dort **The payment from your
  wallet failed. Please try again.**; eine manuelle Überweisung bietet die Seite nie an. Scheitert eine schon
  unterschriebene Zahlung beim Einreichen, zeigt die Seite nur noch diesen Auftrag mit **The payment may have been
  sent.** (bzw. **The payment was refused.**) und **Try again**, das dieselbe Zahlung erneut einreicht; das gilt auch
  nach dem Verlassen und erneuten Öffnen der Seite, solange die Wallet offen bleibt. **Close** auf dem Abschluss führt
  zurück zur Wallet-Startseite.

Das Formular erscheint nur, solange die DFX-Sitzung die eigene der Wallet ist (angemeldet über die Passkey-Wallet mit
ihrer DFX-Anmeldeadresse). Wird die Seite direkt geöffnet (Neuladen, Lesezeichen, Verlauf), meldet sie sich nach dem
Entsperren selbst bei DFX an und bleibt auf derselben Adresse; bis dahin steht dort **Connecting to your DFX account…**.
Schlägt die Anmeldung fehl, zeigt die Seite **DFX could not be reached** mit **Your wallet is fine. Try again in a
moment.** und **Try again**. Solange eine bestätigte Zahlung der Wallet läuft, meldet sich die Seite nicht an und
**Back** ist gesperrt; danach meldet sie sich von selbst an.

Die Aufnahmen von Kamera, Betrag, Prüfung, Abschluss und Empfangen stehen bei 1280×720 und 390×844, dieselben
Schritte zusätzlich bei 390×667 und 390×560.
Der rechte Innenabstand von 52 px (`padding: 0 52px 0 12px`) ist der Platz für die Einheit **sats**; mit dem
Schalter `walletBtcAmount` lässt das Feld auf beiden Seiten 76 px für die Schaltfläche der Einheit frei, links nur
12 px, wenn die Zahl sonst auch mit 16 px nicht passt. Auf einem
Telefon (Viewport höchstens 639 px breit), auf einem Host unter 720 px Höhe und auf dem Abschluss wird ein
Sende-Schritt, der höher ist als der freie Platz, abgeschnitten statt in der Fläche gescrollt. Auf einem
Desktop mit einer Scrollfläche von mindestens 720 px Höhe werden Betrag und Prüfung nicht abgeschnitten,
solange das sichtbare Fenster den Layout-Viewport nicht beschneidet.

## Einstellungen und Wiederherstellung

Öffne **Settings** über das Zahnrad auf der Wallet-Karte. Unter **Display** wählst du die Währung für das
angezeigte Guthaben und die Sprache der App. Die dunkel hinterlegte Schaltfläche zeigt die aktuelle Auswahl.

![Einstellungen mit Anzeige in CHF und ausgewählter Sprache Englisch](../screenshots/baseline/passkey-wallet.spec.ts-passkey-wallet-settings-display-chromium-darwin.png)

Mit dem Schalter `walletLightningAddress` und einer Lightning-Adresse der Spark-Sitzung (siehe «Lightning (Spark)
empfangen») steht vor **Payments** die Gruppe **Lightning address** mit der Adresse und **Copy address**, sobald die
Sitzung sie nennt: registriert, wird eingerichtet oder nicht verfügbar, wie auf Receive.

![Einstellungen mit der Gruppe «Lightning address»](../screenshots/baseline/passkey-wallet-states.spec.ts-passkey-settings-lightning-address-chromium-darwin.png)

### Passkey vor jeder Zahlung

Unter **Payments** steht der Schalter **Passkey before every payment**. Es gibt ihn nur, wenn der Schalter
`walletPaymentConfirmation` der App an ist (sein Wert je Umgebung steht in `src/config/features/`) und wallet-api
in seiner Konfiguration `features.paymentConfirmation` meldet. Sonst zeigt die Wallet die
Gruppe nicht, schickt keine Anfrage an `/v1/wallet/payment-confirmation`, und beide Sendewege laufen wie bisher.

Die Einstellung gehört zum Wallet-Konto und liegt bei wallet-api, nicht auf dem Gerät; ohne Änderung ist sie aus.
Beim Öffnen der Einstellungen liest die Wallet den Wert (**Loading…**); schlägt das fehl, steht **The setting could
not be loaded.** mit **Try again**. Aus heisst **Payments are confirmed with the button.**, an **Every payment needs
your passkey.** Den Schalter kannst du erst bedienen, wenn die Passkey-Abfrage vorbereitet ist (das geschieht von
selbst, sobald der Wert gelesen ist); gelingt das nicht, steht **The setting cannot be changed right now.** mit **Try
again**. Ein Klick auf den Schalter öffnet die Passkey-Abfrage sofort, in beide Richtungen: Währenddessen steht
**Confirm with your passkey…**, und der Schalter zeigt weiter den Wert von wallet-api. Erst mit der Antwort von wallet-api wechselt
er. Gibt die Passkey-Abfrage nichts her (abgebrochen, abgelaufen, vom Browser abgelehnt), bleibt der Wert, und es
steht **The passkey was not confirmed. The setting is unchanged.**; lehnt wallet-api ab, steht sein Satz.

Solange die Einstellung an ist, fragt das Paket vor jeder Zahlung den Passkey, bevor der Schlüssel signiert: für
Bitcoin und für Lightning. Die App verdrahtet das nur; die Prüfung läuft im Paket, und wallet-api nimmt eine Zahlung
ohne frische Passkey-Bestätigung nicht an. Der Ablauf bleibt: **Confirm and send**, danach die Passkey-Abfrage des
Browsers, danach die Signatur. Die Abfrage öffnet sich direkt mit deinem Klick; darum steht auf der Prüfseite
**Your passkey is asked when you confirm.**, wenn dein Konto den Passkey verlangt. Hast du die Einstellung
eingeschaltet, während eine Zahlung schon vorbereitet war, schliesst wallet-api diese Zahlung, ohne dass etwas
gesendet wird. Die Wallet bereitet sie dann von selbst noch einmal vor und zeigt **Nothing was sent yet. Confirm this
payment with your passkey.**

Hat sich die Gebühr einer Lightning-Zahlung nach deiner Bestätigung erhöht, wird nichts signiert: Es steht **The fee
changed. Nothing was sent. Check the new offer.** mit **Show the new offer**. Ist ein Betrag für eine einzelne
Lightning-Zahlung zu gross, steht **This amount is too large to send in one payment. Enter a smaller amount.**; kann
eine eingehende Zahlung noch nicht gutgeschrieben werden, steht bei der Lightning-Zeile **An incoming payment is too
large to be added to your balance right now.**, oder, solange wallet-api dem Gerät die Daten der Leaves noch nicht
übergeben konnte (`claim-sign-context`), **An incoming payment could not be added to your balance yet. It is added
with a later update.** Lehnt das Gerät ab, was es signieren soll, weil es die Anfrage nicht selbst nachbauen oder
lesen kann, steht **Your wallet could not check what it was asked to sign. Nothing was signed. Please try again.**;
ohne deine gültige Bestätigung **This payment is not confirmed by you. Nothing was sent. Please try again.**; und
für eine Lightning-Empfangsanfrage, die nicht die eigene der Wallet ist, **This payment request is not your wallet's
own. Do not use it. Please create a new one.**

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
