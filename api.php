<?php
// Schnittstelle für Gewinnzahlen und Verwaltung.
//   GET  api.php?aktion=zahlen     öffentlich: alle eingetragenen Gewinnzahlen plus Preise der veröffentlichten Nummern
//   POST api.php?aktion=zaehlen    öffentlich: {ereignis: aufruf|suche|treffer}, ohne Cookies
//   GET  api.php?aktion=statistik  nur angemeldet: Aufrufe der letzten Tage
//   GET  api.php?aktion=status     angemeldet? plus Schlüssel für schreibende Anfragen
//   POST api.php?aktion=anmelden   {benutzer, passwort}
//   POST api.php?aktion=abmelden   {schluessel}
//   POST api.php?aktion=speichern  {schluessel, jahr, tag, lose[]}  (Tage in der Zukunft gesperrt, gleicht Preise ab)
//   GET  api.php?aktion=liste&jahr=&tag=  nur angemeldet: Losnummern aus der geheimen Ziehungsliste dieses Tages
declare(strict_types=1);

require __DIR__ . '/privat/kern.php';

$aktion = $_GET['aktion'] ?? '';

if ($aktion === 'zaehlen') {
    // öffentlich, ohne Sitzung; ungültige Ereignisse werden still ignoriert
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $e = json_decode((string) file_get_contents('php://input'), true)['ereignis'] ?? '';
        if (in_array($e, ['aufruf', 'suche', 'treffer'], true)) {
            zaehlen($e);
        }
    }
    http_response_code(204);
    exit;
}

if ($aktion === 'zahlen') {
    // Die geheime Ziehungsliste wird hier nie gelesen, nur die bereits veröffentlichten Preise
    antwort([
        'zahlen' => json_lesen(ZAHLEN_DATEI) ?: new stdClass(),
        'preise' => json_lesen(PREISE_DATEI) ?: new stdClass(),
    ]);
}

sitzung_starten();

switch ($aktion) {
    case 'status':
        if (empty($_SESSION['schluessel'])) {
            $_SESSION['schluessel'] = bin2hex(random_bytes(32));
        }
        antwort([
            'angemeldet' => angemeldet() !== null,
            'benutzer' => angemeldet(),
            'schluessel' => $_SESSION['schluessel'],
        ]);

    case 'anmelden':
        $eingabe = schreibanfrage_pruefen(false);
        if (ist_gesperrt()) {
            fehler('Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.', 429);
        }
        $name = strtolower(trim((string) ($eingabe['benutzer'] ?? '')));
        $passwort = (string) ($eingabe['passwort'] ?? '');
        $benutzer = benutzer_liste();
        // Auch bei unbekanntem Namen prüfen, damit die Antwortzeit nichts verrät
        $hash = $benutzer[$name] ?? password_hash(random_bytes(16), PASSWORD_DEFAULT);
        $ok = password_verify($passwort, $hash) && isset($benutzer[$name]);
        fehlversuch_merken($ok);
        if (!$ok) {
            protokoll('Anmeldung fehlgeschlagen: ' . substr(preg_replace('/[^a-z0-9._-]/', '', $name), 0, 40));
            fehler('Benutzername oder Passwort falsch.', 401);
        }
        session_regenerate_id(true);
        $_SESSION['benutzer'] = $name;
        $_SESSION['zuletzt'] = time();
        $_SESSION['schluessel'] = bin2hex(random_bytes(32));
        protokoll('Angemeldet: ' . $name);
        antwort(['angemeldet' => true, 'benutzer' => $name, 'schluessel' => $_SESSION['schluessel']]);

    case 'abmelden':
        schreibanfrage_pruefen();
        protokoll('Abgemeldet: ' . (angemeldet() ?? '-'));
        $_SESSION = [];
        session_regenerate_id(true);
        antwort(['angemeldet' => false]);

    case 'speichern':
        $eingabe = schreibanfrage_pruefen();
        $wer = angemeldet();
        if ($wer === null) {
            fehler('Bitte anmelden.', 401);
        }
        $jahr = (int) ($eingabe['jahr'] ?? 0);
        $tag = (int) ($eingabe['tag'] ?? 0);
        $lose = $eingabe['lose'] ?? null;
        if ($jahr < 2020 || $jahr > 2100 || $tag < 1 || $tag > 24 || !is_array($lose)) {
            fehler('Jahr, Tag oder Losnummern ungültig.', 400);
        }
        // Gewinnzahlen erst am Tag selbst (oder später) veröffentlichen; Leeren bleibt immer erlaubt
        if ($lose && sprintf('%04d-12-%02d', $jahr, $tag) > date('Y-m-d')) {
            fehler('Der ' . $tag . '.12. ist noch nicht dran. Gewinnzahlen können erst am Tag selbst veröffentlicht werden.', 400);
        }
        $sauber = [];
        foreach ($lose as $nr) {
            $nr = (string) $nr;
            if (!preg_match('/^\d{4,8}$/', $nr)) {
                fehler('Ungültige Losnummer: ' . substr(preg_replace('/[^0-9]/', '', $nr), 0, 10), 400);
            }
            $sauber[$nr] = true;
        }
        $sauber = array_map('strval', array_keys($sauber));
        if (count($sauber) > MAX_LOSE_PRO_TAG) {
            fehler('Zu viele Losnummern für einen Tag.', 400);
        }
        $alle = json_aendern(ZAHLEN_DATEI, function (array $d) use ($jahr, $tag, $sauber) {
            $j = (string) $jahr;
            if ($sauber) {
                $d[$j][(string) $tag] = $sauber;
            } else {
                unset($d[$j][(string) $tag]);
                if (empty($d[$j])) {
                    unset($d[$j]);
                }
            }
            return $d;
        });
        preise_abgleichen($alle);
        protokoll(sprintf('%s: %02d.12.%d mit %d Losnummern gespeichert', $wer, $tag, $jahr, count($sauber)));
        // Nummern, die in der Ziehungsliste dieses Tages fehlen (ohne Liste: Hinweis statt Auflistung)
        $ziehung = json_lesen(ziehung_datei($jahr));
        $antwort = ['gespeichert' => true, 'zahlen' => $alle, 'preise' => json_lesen(PREISE_DATEI) ?: new stdClass(), 'unbekannt' => []];
        if (!$ziehung) {
            $antwort['ohne_liste'] = true;
        } else {
            $bekannt = array_map(fn ($e) => (string) ($e['los'] ?? ''), $ziehung[(string) $tag] ?? []);
            $antwort['unbekannt'] = array_values(array_diff($sauber, $bekannt));
        }
        antwort($antwort);

    case 'liste':
        if (angemeldet() === null) {
            fehler('Bitte anmelden.', 401);
        }
        $jahr = (int) ($_GET['jahr'] ?? 0);
        $tag = (int) ($_GET['tag'] ?? 0);
        if ($jahr < 2020 || $jahr > 2100 || $tag < 1 || $tag > 24) {
            fehler('Jahr oder Tag ungültig.', 400);
        }
        if (sprintf('%04d-12-%02d', $jahr, $tag) > date('Y-m-d')) {
            fehler('Der ' . $tag . '.12. ist noch nicht dran. Gewinnzahlen können erst am Tag selbst veröffentlicht werden.', 400);
        }
        $ziehung = json_lesen(ziehung_datei($jahr));
        if (!$ziehung) {
            antwort(['eintraege' => [], 'ohne_liste' => true]);
        }
        $eintraege = [];
        foreach ($ziehung[(string) $tag] ?? [] as $e) {
            if (is_array($e) && isset($e['los'])) {
                $eintraege[] = [
                    'los' => (string) $e['los'],
                    'preis' => (string) ($e['preis'] ?? ''),
                    'sponsor' => (string) ($e['sponsor'] ?? ''),
                ];
            }
        }
        antwort(['eintraege' => $eintraege]);

    case 'statistik':
        if (angemeldet() === null) {
            fehler('Bitte anmelden.', 401);
        }
        $tage = json_lesen(STATISTIK_DATEI)['tage'] ?? [];
        antwort(['tage' => $tage ?: new stdClass(), 'heute' => date('Y-m-d')]);

    default:
        fehler('Unbekannte Aktion.', 404);
}
