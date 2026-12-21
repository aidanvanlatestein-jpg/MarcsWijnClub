import { Pushmelding } from './onderdelen/Pushmelding'
import { Voorbeeldbalk } from './onderdelen/Voorbeeldbalk'
import { WhatsAppProvider } from './onderdelen/WhatsApp'
import { useRoute, type Ga, type Route } from './route'
import { AVOND_VANZELF, KENMERKEN, OVER_WIJN, TEKSTVOORSTELLEN, V10, VANZELF, VOORRAAD_TELT, VOORSTEL } from './schakelaars'
import { Aanbod } from './schermen/Aanbod'
import { Beheer, Namens } from './schermen/Beheer'
import { Bestelling } from './schermen/Bestelling'
import { Fles, Gewonnen, Veiling } from './schermen/Bieding'
import { Marc } from './schermen/Marc'
import { MijnBestelling } from './schermen/MijnBestelling'
import { BonStatus, NetOp, TerugVanBetalen } from './schermen/Toestanden'
import { Welkom } from './schermen/Welkom'
import { WijnVanDeLijst } from './schermen/WijnVanDeLijst'
import { heeftOpgeslagenSessie, isBinnen, StaatProvider, useKoppeling, useStaat } from './staat'

// Het klikbare prototype. Alles is voorbeeldinhoud uit src/voorbeeld.ts en staat alleen in de browser.
// Met de vlag apiAan in config.json logt het lid echt in via Cognito, komt de avond van de API en betaalt het lid via
// Mollie (in test met de testbetaalpagina). De veiling staat nog alleen in het voorbeeld.
export function App() {
  return (
    <StaatProvider>
      <WhatsAppProvider>
        <Prototype />
      </WhatsAppProvider>
    </StaatProvider>
  )
}

/** Het beheer. Met de vlag aan alleen voor de groep beheer; in het nagebootste prototype kan iedereen erheen. */
const BEHEER: Route['scherm'][] = ['beheer', 'namens']

function Prototype() {
  const [staat] = useStaat()
  const koppeling = useKoppeling()
  const [route, ga] = useRoute()
  // Met een refresh-token in deze browser wacht het scherm op het verversen, in plaats van even het inloggen te tonen.
  if (koppeling.soort === 'laden' && heeftOpgeslagenSessie()) {
    return <div className="app" data-kenmerken={KENMERKEN ? 'aan' : 'uit'} data-over-wijn={OVER_WIJN ? 'aan' : 'uit'} data-tekstvoorstellen={TEKSTVOORSTELLEN ? 'aan' : 'uit'} data-voorraad-telt={VOORRAAD_TELT ? 'aan' : 'uit'} data-voorstel={VOORSTEL ? 'aan' : 'uit'} data-avond-vanzelf={AVOND_VANZELF ? 'aan' : 'uit'} data-vanzelf={VANZELF ? 'aan' : 'uit'} data-v10={V10 ? 'aan' : 'uit'} aria-busy="true" />
  }
  const api = koppeling.soort === 'api'
  const binnen = isBinnen(koppeling, staat)
  const zonderInloggen = route.scherm === 'welkom' || (!api && BEHEER.includes(route.scherm))
  // Een diepe link, zoals #/wijn/… uit een melding, blijft staan: na het inloggen opent hij alsnog.
  const naarWelkom = !binnen && !zonderInloggen
  // Beheer alleen voor de groep beheer. De API controleert de groep zelf; dit verbergt alleen het scherm.
  const geenBeheer = api && BEHEER.includes(route.scherm) && !koppeling.beheer
  // Het beheer krijgt vanaf 900 px een brede indeling met een zijmenu. Dat is alleen CSS (app.css, "Beheer, breed"):
  // elk scherm houdt één opmaak. Ledenschermen blijven op elk scherm de kolom van 430 px.
  const beheer = BEHEER.includes(route.scherm) && !naarWelkom && !geenBeheer
  return (
    <div className={beheer ? 'app beheer' : 'app'} data-kenmerken={KENMERKEN ? 'aan' : 'uit'} data-over-wijn={OVER_WIJN ? 'aan' : 'uit'} data-tekstvoorstellen={TEKSTVOORSTELLEN ? 'aan' : 'uit'} data-voorraad-telt={VOORRAAD_TELT ? 'aan' : 'uit'} data-voorstel={VOORSTEL ? 'aan' : 'uit'} data-avond-vanzelf={AVOND_VANZELF ? 'aan' : 'uit'} data-vanzelf={VANZELF ? 'aan' : 'uit'} data-v10={V10 ? 'aan' : 'uit'}>
      <Voorbeeldbalk ga={ga} />
      <Pushmelding />
      {naarWelkom && route.scherm === 'bon' ? (
        <TerugVanBetalen ga={ga} />
      ) : naarWelkom ? <Welkom ga={ga} blijfHier /> : geenBeheer ? <Aanbod ga={ga} /> : <Scherm route={route} ga={ga} />}
    </div>
  )
}

function Scherm({ route, ga }: { route: Route; ga: Ga }) {
  switch (route.scherm) {
    case 'welkom':
      return <Welkom ga={ga} />
    case 'aanbod':
      return <Aanbod ga={ga} />
    case 'wijn':
      return <WijnVanDeLijst key={route.wijnId} wijnId={route.wijnId} ga={ga} />
    case 'bestelling':
      return <Bestelling ga={ga} />
    case 'bon':
      return <BonStatus key={route.bestellingId} bestellingId={route.bestellingId} ga={ga} />
    case 'net-op':
      return <NetOp ga={ga} />
    case 'fles':
      return <Fles key={route.wijnId} wijnId={route.wijnId} ga={ga} />
    case 'veiling':
      return <Veiling key={route.wijnId} wijnId={route.wijnId} ga={ga} />
    case 'gewonnen':
      return <Gewonnen wijnId={route.wijnId} ga={ga} />
    case 'mijn-bestelling':
      return <MijnBestelling ga={ga} />
    case 'marc':
      return <Marc ga={ga} />
    case 'beheer':
      return <Beheer key={`${route.tab ?? 'avond'}/${route.lijstId ?? ''}`} ga={ga} tab={route.tab ?? 'avond'} lijstId={route.lijstId} />
    case 'namens':
      return <Namens ga={ga} />
  }
}
