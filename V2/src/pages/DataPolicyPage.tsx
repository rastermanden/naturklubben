/**
 * Politik for dataopbevaring.
 *
 * Teksten er den gamle apps, med de tekniske navne rettet: Convex Auth i
 * stedet for Supabase Auth, Convex' filstorage i stedet for Supabase Storage.
 * Afsnittene om dataudlevering, kontosletning og prøvemedlemskaber beskriver
 * funktioner, som endnu ikke er portet til V2 -- de skal læses igennem, når de
 * lander, så siden ikke lover mere, end appen gør. Se rapporten.
 */
export default function DataPolicyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <h1 className="text-3xl font-semibold text-ink-body">
        Politik for dataopbevaring
      </h1>
      <p className="mt-3 text-ink-muted">
        Naturklubben opbevarer kun data, der er nødvendige for medlemsappen og
        klubbens fælles historik. Denne side beskriver, hvad der gemmes, og hvad
        der sker, når du sletter din konto.
      </p>

      <div className="mt-8 grid gap-7 text-ink">
        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Konto, profil og medlemsadgang
          </h2>
          <p className="mt-2">
            Loginoplysninger administreres af Convex Auth. Navn, pronominer,
            hjertesager, avatar og chatfarve bruges til at vise dig i appen,
            mens din e-mail på medlemslisten afgør, om du må oprette en konto.
            Oplysningerne opbevares, mens kontoen er aktiv, og slettes ved
            kontosletning.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Chat og kalender
          </h2>
          <p className="mt-2">
            Chatbeskeder og kalenderbegivenheder er fælles klubhistorik. Ved
            kontosletning fjernes forbindelsen til din profil, og indholdet
            vises som fra “Tidligere medlem”. Navn, avatar, e-mail og bruger-id
            bevares ikke sammen med historikken. Tilmeldinger til begivenheder
            slettes.
          </p>
          <p className="mt-2">
            Chatten gemmer, hvor langt du senest har læst i hvert rum, og viser
            det for de andre i rummet: din avatar står under den seneste besked,
            du har læst. Det kan ikke slås fra. Oplysningen slettes sammen med
            din konto og er med i din dataudlevering.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Billeder og lager
          </h2>
          <p className="mt-2">
            Originaler, webversioner, miniaturebilleder og avatarer opbevares i
            Convex' filstorage. Når du sletter et billede eller din konto,
            fjernes filerne og deres metadata straks. Der er ingen papirkurv
            eller gendannelsesperiode. Hvis lagerudbyderen fejler undervejs,
            erklæres sletningen ikke færdig: metadata og konto bevares, mens
            enkelte filer kan være væk. Et nyt forsøg fortsætter sikkert med de
            resterende filer.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Push-notifikationer
          </h2>
          <p className="mt-2">
            Browserens push-endpoint og krypteringsnøgler gemmes kun for at
            levere valgte notifikationer. De slettes, når du slår funktionen
            fra, når push-tjenesten melder abonnementet udløbet, eller når
            kontoen slettes. Dine valg pr. notifikationstype gemmes på din
            profil, og en log over, hvilke notifikationer du har fået, gemmes i
            90 dage, så du ikke får den samme to gange. Begge slettes ved
            kontosletning.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Ansøgninger om prøvemedlemskab
          </h2>
          <p className="mt-2">
            Navn, e-mail, motivation, afgørelse og et eventuelt push-abonnement
            bruges til at behandle og besvare ansøgningen. Alle afgjorte
            ansøgninger og deres pushdata slettes automatisk 90 dage efter
            afgørelsen. Uafgjorte ansøgninger slettes efter 12 måneder.
            Godkendte medlemmers e-mail bliver på medlemslisten, indtil
            medlemsadgangen fjernes eller kontoen slettes. Spam-beskyttelsen
            gemmer kun HMAC-hashes af e-mail- og netværkssignaler, aldrig de rå
            værdier, og sletter dem efter 25 timer.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Ansøgninger om at deltage i åbne begivenheder
          </h2>
          <p className="mt-2">
            Folk uden for klubben kan søge om at deltage i en begivenhed, som
            arrangøren har åbnet for ikke-medlemmer. Navn, e-mail, antal
            personer og en eventuel besked bruges kun til at behandle
            ansøgningen, og oplysningerne kan kun ses af begivenhedens arrangør
            og klubbens administratorer. Arrangøren svarer selv fra sin egen
            mailklient -- der sendes ingen automatisk mail. Andre medlemmer ser
            kun antallet af godkendte gæster. Alle ansøgninger til en begivenhed
            -- godkendte, afviste og ubesvarede -- slettes automatisk 30 dage
            efter, at begivenheden er afholdt. Slettes begivenheden, slettes
            ansøgningerne med det samme. Spam-beskyttelsen gemmer, som for
            prøvemedlemskaber, kun HMAC-hashes af e-mail- og netværkssignaler og
            sletter dem efter 25 timer.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">Shop</h2>
          <p className="mt-2">
            Hvis du siger, at du er interesseret i et produkt, gemmer vi det på
            din profil. Hvis du forudbestiller, gemmer vi navn, e-mail, telefon,
            leveringsadresse, pakkeshop, fragttype og betalingsstatus, så pakken
            kan sendes. Stripe behandler selve betalingen. Shipmondo bruges, når
            pakken sendes. Ved kontosletning slettes din interesse. En åben
            forudbestilling skal sendes eller refunderes, før kontoen kan
            slettes. Når pakken er sendt eller beløbet er refunderet, bliver
            ordren stående uden navn, e-mail, telefon, adresse og pakkeshop. En
            ubetalt ordre med en åben Stripe-session bliver stående, indtil
            betalingen er afklaret.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Inaktive konti
          </h2>
          <p className="mt-2">
            Konti uden login i 24 måneder gennemgås af en administrator.
            Naturklubben sletter ikke automatisk en inaktiv konto uden først at
            kontakte medlemmet. Et medlem kan altid selv starte permanent
            kontosletning fra profilsiden.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Din ret til dataudlevering
          </h2>
          <p className="mt-2">
            Fra profilsiden kan du hente en maskinlæsbar JSON-kopi af din
            profil, dine egne chatbeskeder, metadata for dine billeder og dine
            aktivitetstilmeldinger. Billedfilerne henvises med personlige,
            signerede links, som udløber efter 15 minutter. Udleveringen kræver,
            at du bekræfter din nuværende adgangskode igen, og den indeholder
            ikke andre medlemmers profiler, beskeder eller private oplysninger.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink-body">
            Adgang og sikkerhed
          </h2>
          <p className="mt-2">
            Medlemsdata er beskyttet af adgangskontrol i backend'en. Følsomme
            operationer udføres server-side og udleder altid identiteten fra den
            godkendte login-session. Dataudlevering og kontosletning kræver den
            nuværende adgangskode; kontosletning kræver desuden en særskilt
            tekstbekræftelse.
          </p>
        </section>
      </div>
    </main>
  )
}
