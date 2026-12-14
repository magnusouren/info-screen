// Server-side environment values. Do NOT import into client components.

export const metContact = process.env.MET_CONTACT_EMAIL ?? "";

// User-Agent sent to api.met.no — they require a contact e-mail per their TOS.
// See https://api.met.no/doc/TermsOfService
export const userAgent = `infoskjerm/1.0 ${metContact}`.trim();

// SmartThings OAuth-In SmartApp (PAT-er varer bare 24t, så vi bruker en ordentlig
// OAuth-integrasjon i stedet). Opprettes med SmartThings CLI — se lib/smartthingsAuth.ts.
export const smartThingsClientId = process.env.SMARTTHINGS_CLIENT_ID ?? "";
export const smartThingsClientSecret =
  process.env.SMARTTHINGS_CLIENT_SECRET ?? "";
// Må matche nøyaktig redirectUri registrert på SmartApp-en,
// f.eks. https://ditt-domene.vercel.app/api/smartthings/callback
export const smartThingsRedirectUri =
  process.env.SMARTTHINGS_REDIRECT_URI ?? "";

// Passord som beskytter hele infoskjermen når den er deployet offentlig
// (f.eks. på Vercel). Sett en egen verdi i .env.local / Vercel sine
// miljøvariabler — se proxy.ts og app/login.
export const dashboardPassword = process.env.DASHBOARD_PASSWORD ?? "";

// Hemmelig token for iOS Snarveier (og andre skript) som kaller
// /api/shortcuts/* uten innloggings-cookie. Sendes som
// «Authorization: Bearer <token>». Står den tom, er endepunktene avslått.
export const shortcutsToken = process.env.SHORTCUTS_TOKEN ?? "";

// Token for Elvias MeterValue API (faktisk strømforbruk fra AMS-måleren).
// Opprettes på Elvia Min side → Tilganger → «Opprett token for målerverdier i API».
// Står den tom, svarer /api/consumption med 503 og forbruket vises ikke.
export const elviaMeterValueToken = process.env.ELVIA_METERVALUE_TOKEN ?? "";
