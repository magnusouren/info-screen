// ─── Infoskjerm-konfigurasjon ────────────────────────────────────────────────
// Endre disse verdiene for å tilpasse skjermen til din lokasjon.

export const config = {
    // Geografisk posisjon
    location: {
        lat: 59.92312062821025,
        lon: 10.77223142198102,
        name: 'Sofienberg',
    },

    // Kveldsoppsett på mobil: i dette tidsvinduet flyttes Scener og Lys over
    // Avganger og Bysykkel. Vinduet kan gå over midnatt; `to` er eksklusiv.
    layout: {
        evening: { from: '18:00', to: '05:00' },
    },

    // Busstopp fra Entur (NSR-format)
    // Finn din stopp-ID på: https://stoppested.entur.org/
    // Legg til flere objekter for å vise flere stopp.
    bus: {
        stops: [] as { stopId: string; maxDepartures: number }[],
    },

    // Strømprisområde
    // Gyldige verdier: NO1 (Oslo), NO2 (Kristiansand), NO3 (Trondheim),
    //                  NO4 (Tromsø), NO5 (Bergen)
    electricity: {
        priceArea: 'NO1',

        // Hva strømmen faktisk koster oss, brukt til å regne forbruket fra Elvia
        // om til kroner. Vi har Norgespris, så kWh-prisen er fast; forskjellen
        // mot spotpris gjøres opp på nettleiefakturaen. Tallene er hentet fra
        // fakturaen (Fjordkraft, november 2026) og gir samme sum som den.
        cost: {
            // Norgespris i øre/kWh eks. mva, med dato prisen gjelder fra.
            // 2027: 45 øre er regjeringens forslag i statsbudsjettet — sjekk
            // vedtatt pris. Norgespris gjelder bare til 5 000 kWh/mnd.
            norgespris: [
                { from: '2025-10-01', ore: 40 },
                { from: '2027-01-01', ore: 45 },
            ],
            // Strømavtalen («Strøm til spotpris»), inkl. mva slik leverandøren
            // oppgir den: påslag i øre/kWh og fastbeløp i kr/mnd. Fastbeløpet
            // tas med i summen for måneder, ikke for dager og uker.
            markupOreInclVat: 5.9 as number,
            monthlyFeeKr: 69 as number,
            // Merverdiavgift på Norgespris (0 i Nordland, Troms og Finnmark).
            vat: 0.25 as number,

            // Nettleie fra Elvia, inkl. mva. Endres som regel 1. januar.
            grid: {
                // Energiledd i øre/kWh: dag = hverdager (man–fre) 06–22,
                // ellers natt/helg. Helligdager regnes som hverdager her.
                energyDayOre: 36.24 as number,
                energyNightOre: 21.24 as number,
                dayHours: { from: 6, to: 22 },
                // Elavgift (8,91) + Energifondet (1,25), øre/kWh.
                taxesOre: 10.16 as number,
                // Fastledd (kapasitetstrinn 0–2 kW), kr/mnd.
                fixedKr: 150 as number,
            },
        },
    },

    // Kalender (iCal-feed). Legg til så mange kilder du vil.
    // For Google Calendar: Innstillinger → Integrer kalender →
    //   "Hemmelig adresse i iCal-format". Lagre URL-en i .env.local under
    //   nøkkelen du oppgir i envKey under (f.eks. CALENDAR_URL_PRIVATE).
    calendar: {
        sources: [
            {
                name: 'Privat',
                envKey: 'CALENDAR_URL_PRIVATE',
                color: '#7aa2f7',
            },
            {
                name: 'Familie',
                envKey: 'CALENDAR_URL_FAMILY',
                color: '#f7d87a',
            },
        ],
        daysAhead: 14,
        maxEvents: 6,
    },

    // SmartThings (smarthjem-scener). Kobles til via en egen OAuth-In SmartApp
    // (opprettet med `smartthings apps:create`) — se lib/smartthingsAuth.ts.
    smartThings: {
        // Valgfri mapping fra scene-navn (slik det er skrevet i SmartThings-appen)
        // til ikon i UI-et. Scener uten mapping her får standardikonet.
        sceneIcons: {
            'God natt': 'moon',
            'God morgen': 'sun',
            Borte: 'power',
            Dag: 'house',
            Dempet: 'sundim',
            'Alt på': 'lightbulb',
            TV: 'television',
            Leggetid: 'moonstars',
            Kveld: 'sunhorizon',
        } as Record<string, string>,

        // Mapping fra SmartThings sin roomId til visningsnavn for lys-siden.
        // Finn roomId-ene dine ved å inspisere enhetene via SmartThings API
        // (GET /v1/devices) — vi ber ikke om r:locations:*-scope for å slippe
        // å hente de faktiske romnavnene derfra.
        rooms: {
            '8b374516-caa5-45e9-97ff-5eea6338f155': 'Stue',
            'd33aae1f-06e9-4d3a-9c74-a09e6504bd30': 'Kjøkken',
            'fb744aae-6342-47a1-9058-0547c837136d': 'Soverom',
            'b870030c-92d3-436a-8677-21b88be89c9d': 'Bod',
        } as Record<string, string>,

        // Lys som skal vises samlet med én felles fader i lys-modalen (men kan
        // utvides for å styre hvert lys for seg). Nøkkelen er gruppenavnet som
        // vises i UI-et, verdien er de nøyaktige lys-labelene (slik de står i
        // SmartThings-appen) som hører til gruppen.
        lightGroups: {
            Trippel: ['Trippel Topp', 'Trippel Midt', 'Trippel Nede 1'],
            'Tak Kjøkken': ['Tak Kjøkken 1', 'Tak Kjøkken 2', 'Tak Kjøkken 3'],
        } as Record<string, string[]>,

        // Lyskontrollen på hovedskjermen: 'card' = samme lyskort som i
        // lys-modalen (lysstyrke-slider + faste fargetemperaturer) for alle lys,
        // 'pad' = den gamle 2D-flaten (x = fargetemperatur, y = lysstyrke).
        quickControl: 'card' as 'card' | 'pad',

        // "Smarte" scene-forslag som vises øverst på mobil. Første regel som
        // matcher nåværende ukedag og klokkeslett vinner, og de første (maks to)
        // scenene i lista som faktisk finnes i SmartThings vises.
        // Ukedager: 1 = mandag … 7 = søndag. Tidsvinduer kan gå over midnatt
        // (f.eks. 22:00–02:00); `to` er eksklusiv.
        suggestions: [
            { days: [1, 2, 3, 4, 5, 6, 7], from: '05:00', to: '11:00', scenes: ['God morgen', 'Borte'] },
            { days: [1, 2, 3, 4, 5, 6, 7], from: '11:00', to: '15:00', scenes: ['Dag', 'Borte'] },
            { days: [1, 2, 3, 4, 5, 6, 7], from: '15:00', to: '21:00', scenes: ['Kveld', 'Dempet'] },
            { days: [1, 2, 3, 4, 5, 6, 7], from: '21:00', to: '00:00', scenes: ['Leggetid', 'God natt'] },
            { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '05:00', scenes: ['God natt', 'God morgen'] },
        ] as { days: number[]; from: string; to: string; scenes: string[] }[],
    },
} as const;

export type Config = typeof config;
