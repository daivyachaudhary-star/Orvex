import type { LegalContent } from "../types";

/** Estonian. Draft translation by Claude: a lawyer and a native speaker must check it. */
export const et: LegalContent = {
  terms: {
    title: "Kasutustingimused",
    summary:
      "Orvex on tööriist ettevõtetele, mitte tarbijatele. Simulatsioonid on hinnangud, mis põhinevad teie numbritel ja meie eeldustel: need ei ole ennustused ega professionaalne nõuanne ning otsused teete teie. Meie vastutus on piiratud niivõrd, kuivõrd Eesti õigus seda lubab.",
    sections: [
      {
        id: "who",
        heading: "1. Kes me oleme",
        body: [
          "Orvexi („Teenus“) osutab {company}, registrikood {regCode}, aadress {address} („meie“). Meiega saab ühendust aadressil {email}.",
          "Need tingimused on leping meie ja Teenust kasutava ettevõtte („teie“) vahel. Need kehtivad hetkest, mil te nendega esimesel sisselogimisel nõustute.",
        ],
      },
      {
        id: "business-only",
        heading: "2. Ainult ettevõtetele",
        body: [
          "Teenus on mõeldud ainult ettevõtetele: äriühingutele, füüsilisest isikust ettevõtjatele ja muudele organisatsioonidele, kes tegutsevad oma majandus- või kutsetegevuses. Teenust ei pakuta tarbijatele.",
          "Tingimustega nõustudes kinnitate, et kasutate Teenust ettevõtte jaoks ja teil on õigus selle nimel tingimustega nõustuda.",
        ],
      },
      {
        id: "service",
        heading: "3. Mida Teenus teeb",
        body: [
          "Te kirjeldate oma ettevõtet ja proovite seejärel muudatusi, näiteks teistsuguseid lahtiolekuaegu või töötajate arvu. Teenus käivitab simulatsioone ja näitab võimalike tulemuste vahemikku.",
          "Iga number on märgistatud selle järgi, kust see pärineb: kontrollitud andmed, teie antud teave, meie eeldused või simulatsioon. Tulemusi võib aidata selgitada tehisintellekti assistent, mis on alati tehisintellektina märgistatud.",
        ],
      },
      {
        id: "estimates",
        heading: "4. Hinnangud, mitte ennustused ega nõuanded",
        body: [
          "Simulatsioonid on mudelid. Need sõltuvad teie sisestatud numbritest ja eeldustest, mis ei pruugi teie ettevõttele sobida. Simulatsioon näitab usutavate tulemuste vahemikku; tegelik tulemus võib jääda sellest vahemikust välja.",
          "Väärtused märgisega „Eeldatud“ on üldised lähtekohad ja neid ei ole teie ettevõtte põhjal kontrollitud. Asendage need võimaluse korral oma numbritega.",
          "Miski Teenuses ei ole finants-, raamatupidamis-, maksu-, õigus-, tööõigus- ega muu professionaalne nõuanne. Enne olulist otsust konsulteerige pädeva nõustajaga.",
          "Me ei luba ühtegi tulemust, näiteks suuremat käivet, väiksemaid kulusid ega kasumit. Ainult teie otsustate, mida teha, ja vastutate oma otsuste ning nende tagajärgede eest.",
        ],
      },
      {
        id: "ai",
        heading: "5. Tehisintellekti assistent",
        body: [
          "Tehisintellekti assistenti kasutades suhtlete tarkvaraga, mitte inimesega. Selle vastused luuakse automaatselt ja võivad olla valed või puudulikud, kuigi assistent on ehitatud kasutama Teenuse enda arvutusi. Kontrollige olulist enne, kui sellele tuginete.",
          "Ärge sisestage assistendile eriliiki isikuandmeid (näiteks terviseandmeid) ega teiste inimeste isikuandmeid, kui Teenus neid ei küsi.",
        ],
      },
      {
        id: "account",
        heading: "6. Teie konto",
        body: [
          "Sisse logite oma e-posti aadressile saadetud lingiga. Hoidke juurdepääs sellele postkastile turvalisena: igaüks, kes saab seda lugeda, saab teie nimel sisse logida. Andke meile kohe teada, kui arvate, et keegi teine on teie kontot kasutanud.",
          "Esitage meile õiget teavet ja hoidke see ajakohasena. Vastutate selle eest, mida teie konto kaudu tehakse.",
        ],
      },
      {
        id: "your-data",
        heading: "7. Teie andmed",
        body: [
          "Teie sisestatud teave jääb teie omaks. Lubate meil seda säilitada, töödelda ja kuvada ainult selleks, et osutada teile Teenust, hoida seda turvalisena ja täita oma seadusest tulenevaid kohustusi.",
          "Vastutate sisestatud teabe õigsuse eest ja selle eest, et teil on õigus seda sisestada.",
          "Me ei müü teie andmeid. Me ei kasuta teie ettevõtte andmeid ühelgi muul eesmärgil, sealhulgas tehisintellekti mudelite treenimiseks, kui te pole sellega eelnevalt nõustunud.",
          "Võite igal ajal küsida oma andmete koopiat levinud masinloetavas vormingus.",
        ],
      },
      {
        id: "processing",
        heading: "8. Isikuandmed, mida töötleme teie nimel",
        body: [
          "Kui teie sisestatud teave sisaldab teiste inimeste isikuandmeid (näiteks tuvastatavate töötajate graafikuid või palku), olete nende andmete vastutav töötleja ja meie töötleme neid teie nimel volitatud töötlejana isikuandmete kaitse üldmääruse artikli 28 alusel. Sel juhul me:",
          {
            list: [
              "töötleme neid ainult Teenuse osutamiseks ja teie dokumenteeritud juhiste alusel, milleks on need tingimused ja teie Teenuse kasutamine;",
              "tagame, et kõik, kellel on neile juurdepääs, on seotud konfidentsiaalsuskohustusega;",
              "kaitseme neid asjakohaste tehniliste ja korralduslike meetmetega (vt privaatsuspoliitika jaotist „Turvalisus“);",
              "kasutame ainult privaatsuspoliitikas loetletud alamtöötlejaid, teatame teile uuest alamtöötlejast ette ja anname võimaluse vastu vaielda; kui me ei suuda vastuväidet lahendada, võite Teenuse kasutamise lõpetada;",
              "aitame teil vastata asjaomaste inimeste taotlustele ning täita teie enda turvalisuse ja rikkumisest teatamise kohustusi;",
              "teatame teile põhjendamatu viivituseta pärast seda, kui saame teada neid andmeid puudutavast isikuandmetega seotud rikkumisest;",
              "kustutame need või teie soovil tagastame need, kui lõpetate Teenuse kasutamise, välja arvatud juhul, kui seadus nõuab nende säilitamist;",
              "anname teile teabe, mida vajate nende kohustuste täitmise tõendamiseks, ja võimaldame mõistliku etteteatamisega mõistlikke auditeid.",
            ],
          },
          "Kinnitate, et teil on nende andmete sisestamiseks õiguslik alus ja et olete asjaomaseid inimesi teavitanud nii, nagu seadus nõuab.",
        ],
      },
      {
        id: "acceptable-use",
        heading: "9. Lubatud kasutus",
        body: [
          "Te ei tohi:",
          {
            list: [
              "rikkuda Teenuse kaudu seadust ega kellegi õigusi;",
              "püüda pääseda kontodele või andmetele, mis ei ole teie omad, ega testida, uurida või üle koormata meie süsteeme;",
              "laadida üles pahavara ega kahjulikku koodi;",
              "kopeerida, kraapida ega edasi müüa Teenust ega seda pöördprojekteerida, välja arvatud seadusega lubatud ulatuses.",
            ],
          },
          "Võime juurdepääsu peatada, kui meil on põhjendatud alus arvata, et neid reegleid rikutakse. Ütleme teile põhjuse, kui seadus või turvalisus seda ei takista.",
        ],
      },
      {
        id: "fees",
        heading: "10. Tasud",
        body: [
          "Teenus on varajase juurdepääsu ajal praegu tasuta.",
          "Kui kehtestame tasud, teatame hinna ja tingimused vähemalt 30 päeva ette. Tasu ei võeta enne, kui olete tasulise paketiga nõustunud. Hinnad on näidatud ilma käibemaksuta, kui ei ole märgitud teisiti.",
        ],
      },
      {
        id: "availability",
        heading: "11. Kättesaadavus ja muudatused Teenuses",
        body: [
          "Teenus on varajases arendusjärgus. Püüame hoida selle kättesaadava ja korrektsena, kuid pakume seda „nagu on“ ja „nagu kättesaadav“, tagamata, et see töötab katkestusteta, vigadeta või sobib konkreetseks otstarbeks.",
          "Võime funktsioone muuta, lisada või eemaldada. Kui eemaldame midagi olulist, mida kasutate, teatame sellest aegsasti.",
        ],
      },
      {
        id: "ip",
        heading: "12. Intellektuaalomand",
        body: [
          "Teenus, selle tarkvara, mudelid ja kujundus kuuluvad meile. Saate lihtlitsentsi, mida ei saa edasi anda, kasutada Teenust oma ettevõtte jaoks nende tingimuste kehtivuse ajal.",
          "Teie andmed ja teie tehtud otsused kuuluvad teile. Kui saadate meile ettepanekuid, võime neid kasutada ilma teie ees kohustusi võtmata.",
        ],
      },
      {
        id: "liability",
        heading: "13. Vastutuse piiramine",
        body: [
          "Me ei vastuta kaudse ega järelkahju eest, sealhulgas saamata jäänud tulu, käibe, kokkuhoiu või maine kaotuse eest ega kahju eest, mis tuleneb ärilistest otsustest, mille olete Teenuse põhjal teinud.",
          "Meie kogu vastutus kõigi nõuete eest mis tahes 12-kuulise perioodi jooksul on piiratud suuremaga järgmistest: tasud, mille olete meile selle perioodi eest maksnud, või 100 eurot.",
          "Need piirangud ei kehti, kui oleme kahju tekitanud tahtlikult või raske hooletuse tõttu, ega juhul, kui Eesti õigus ei luba vastutust piirata.",
        ],
      },
      {
        id: "your-responsibility",
        heading: "14. Teie vastutus",
        body: [
          "Kui keegi esitab meile nõude, sest sisestasite andmeid ilma selleks õigust omamata või rikkusite neid tingimusi, hüvitate meile sellest tekkinud mõistlikud kulud ja kahju.",
        ],
      },
      {
        id: "ending",
        heading: "15. Lepingu lõpetamine",
        body: [
          "Võite igal ajal lõpetada Teenuse kasutamise ja paluda oma konto kustutada, kirjutades aadressile {email}.",
          "Võime lepingu lõpetada 30-päevase etteteatamisega või kohe, kui rikute neid tingimusi oluliselt.",
          "Lepingu lõppemisel kustutame teie andmed 30 päeva jooksul, välja arvatud juhul, kui seadus nõuab osa neist säilitada. Enne seda võite küsida koopiat.",
        ],
      },
      {
        id: "changes",
        heading: "16. Tingimuste muutmine",
        body: [
          "Teatame olulistest muudatustest Teenuses või e-posti teel vähemalt 30 päeva enne nende jõustumist, välja arvatud juhul, kui seadus nõuab muudatust varem. Palume teil uue versiooniga nõustuda enne, kui jätkate, ja säilitame andmed selle kohta, millise versiooniga ja millal nõustusite.",
          "Kui te muudatusega ei nõustu, võite Teenuse kasutamise lõpetada enne selle jõustumist.",
        ],
      },
      {
        id: "law",
        heading: "17. Kohaldatav õigus ja vaidlused",
        body: [
          "Nendele tingimustele kohaldatakse Eesti Vabariigi õigust.",
          "Püüame kõigepealt lahendada iga erimeelsuse teiega läbirääkimiste teel. Kui see ei õnnestu, lahendab vaidlused Harju Maakohus Tallinnas, kui seadus ei nõua teist kohut.",
        ],
      },
      {
        id: "other",
        heading: "18. Muud tingimused",
        body: [
          "Need tingimused on saadaval inglise, eesti ja vene keeles. Kui versioonid erinevad, kehtib ingliskeelne versioon.",
          "Kui osa tingimustest on kehtetu, kehtib ülejäänu edasi. Kui me ei kasuta oma õigust kohe, ei loobu me sellest. Kumbki pool ei vastuta rikkumise eest, mille on põhjustanud tema mõistliku kontrolli alt väljas olevad sündmused.",
          "Võime selle lepingu üle anda ettevõttele, kes võtab Teenuse üle, ja teatame teile sellest. Teie võite lepingu üle anda ainult meie kirjalikul nõusolekul.",
        ],
      },
    ],
  },

  privacy: {
    title: "Privaatsuspoliitika",
    summary:
      "Kogume võimalikult vähe isikuandmeid: peamiselt teie e-posti aadressi ja ettevõtte teavet, mille ise sisestate. Teie andmeid hoitakse ELis. Me ei müü neid, ei kasuta neid reklaamiks ega kasuta jälgimisküpsiseid.",
    sections: [
      {
        id: "controller",
        heading: "1. Kes vastutab",
        body: [
          "Selles poliitikas kirjeldatud isikuandmete vastutav töötleja on {company}, registrikood {regCode}, aadress {address}. Privaatsusküsimustes kirjutage aadressil {email}.",
        ],
      },
      {
        id: "roles",
        heading: "2. Kaks rolli",
        body: [
          "Teie konto ja Teenuse kasutamise puhul otsustame meie, kuidas isikuandmeid kasutatakse, seega oleme vastutav töötleja.",
          "Kui sisestate ettevõtte teabe osana teiste inimeste isikuandmeid (näiteks töötajate andmeid), on teie ettevõte nende andmete vastutav töötleja ja meie töötleme neid ainult teie nimel. Selle reeglid on kasutustingimuste punktis 8.",
        ],
      },
      {
        id: "data",
        heading: "3. Mida me kogume",
        body: [
          {
            list: [
              "Konto: teie e-posti aadress ning registreerumise ja sisselogimise ajad.",
              "Nõustumise kirje: milliste kasutustingimuste ja selle poliitika versioonidega te nõustusite, millal ja mis keeles.",
              "Teie sisestatud ettevõtte teave: näiteks ettevõtte nimi, tüüp, riik, lahtiolekuajad, hinnad, töötajad ja kulud. See puudutab tavaliselt ettevõtet, mitte inimest, kuid võib olla isikuandmed, kui olete füüsilisest isikust ettevõtja või kui see võimaldab tuvastada üksikuid töötajaid.",
              "Tehnilised andmed: teie IP-aadress, brauseri tüüp ja päringute ajad, mida meie teenusepakkujad lühiajaliselt turvalisuse ja lehtede edastamise jaoks salvestavad.",
              "Teie seaded: keel ning hele või tume teema, mida hoitakse teie seadmes küpsistes.",
              "Teie vestlused assistendi CHRONOSega: iga küsimus ja iga vastus koos selles näidatud simulatsioonide ja graafikutega. Hoiame neid, et saaksite vestluse uuesti avada ja jätkata. Teie vestlusi näete ainult teie ja võite igaühe neist igal ajal kustutada. Samuti e-kirjad, mida meile saadate.",
            ],
          },
          "Me ei küsi ja te ei tohiks sisestada eriliiki andmeid, näiteks terviseandmeid. Me ei kogu maksekaardi andmeid.",
        ],
      },
      {
        id: "purposes",
        heading: "4. Miks me andmeid kasutame ja millisel õiguslikul alusel",
        body: [
          {
            list: [
              "Teenuse osutamiseks: konto loomine, sisselogimine, ettevõtte teabe säilitamine ja simulatsioonide käivitamine. Alus: teiega sõlmitud lepingu täitmine (isikuandmete kaitse üldmääruse artikli 6 lõike 1 punkt b).",
              "Teenuse turvalisena hoidmiseks ja vigade parandamiseks. Alus: meie õigustatud huvi turvalise ja toimiva teenuse vastu (artikli 6 lõike 1 punkt f).",
              "Selle kirje pidamiseks, milliste tingimustega te nõustusite. Alus: meie õigustatud huvi suuta näidata, milles kokku lepiti (artikli 6 lõike 1 punkt f).",
              "Teile Teenuse või nende dokumentide muudatustest teatamiseks. Alus: meie leping teiega (artikli 6 lõike 1 punkt b).",
              "Seadusest tulenevate kohustuste täitmiseks, näiteks raamatupidamisreeglid, kui Teenus muutub tasuliseks. Alus: juriidiline kohustus (artikli 6 lõike 1 punkt c).",
            ],
          },
          "Me ei saada turunduslikke e-kirju ilma teie nõusolekuta. Me ei tee teie kohta ainult automatiseeritud töötlusel põhinevaid otsuseid, millel on õiguslikud või samaväärselt olulised tagajärjed.",
        ],
      },
      {
        id: "processors",
        heading: "5. Kus teie andmeid hoitakse ja kes meid aitavad",
        body: [
          "Kasutame järgmisi teenusepakkujaid (alamtöötlejaid). Igaüks neist on seotud andmetöötluslepinguga.",
          {
            list: [
              "Supabase: andmebaas, sisselogimine ja sisselogimiskirjad. Andmeid hoitakse ELis (Iirimaal).",
              "Meie majutusteenuse pakkuja [kinnitamisel, nt Vercel Inc.]: käitab veebisaiti ja võtab vastu päringuid, sealhulgas IP-aadresse.",
              "Meie tehisintellekti teenusepakkuja [nimetatakse enne tehisintellekti assistendi käivitamist]: saab ainult selle, mis on vajalik assistendile esitatud küsimusele vastamiseks, ega kasuta seda oma mudelite treenimiseks.",
            ],
          },
          "Mõned teenusepakkujad asuvad väljaspool Euroopa Majanduspiirkonda või võivad andmetele sealt juurde pääseda. Sel juhul on edastamine kaitstud Euroopa Komisjoni tüüptingimuste või kaitse piisavuse otsusega, näiteks ELi-USA andmekaitseraamistikuga.",
          "Uuendame seda loetelu enne uue teenusepakkuja lisamist.",
          "Ettevõtte leidmine registreerimisel: sammul \"Kas see oled sina?\" saadetakse sinu sisestatud ettevõtte nimi ja asukoht e-äriregistrile (Registrite ja Infosüsteemide Keskus) ja OpenStreetMapi otsinguteenusele (OpenStreetMap Foundation, Ühendkuningriik, millele kehtib ELi kaitse piisavuse otsus) ning Google Placesile ainult siis, kui oleme selle sisse lülitanud. Nad saavad need sõnad ja meie serveri aadressi, mitte kunagi sinu e-posti. Need on avalikud allikad, mida me otsime, mitte meie volitatud töötlejad. Salvestame ainult selle, mille sa valid: ettevõtte ärinime, registrikoodi ja registrijärgse aadressi ning iga koha nime, aadressi, kaardiasukoha ja kaardiviite. FIE ärinimi võib olla inimese nimi; see pärineb avalikust registrist.",
        ],
      },
      {
        id: "retention",
        heading: "6. Kui kaua me andmeid hoiame",
        body: [
          {
            list: [
              "Konto, ettevõtte teave ja nõustumise kirjed: konto olemasolu ajal, seejärel kustutatakse 30 päeva jooksul pärast konto sulgemist.",
              "Vestlused CHRONOSega: kuni te need kustutate (igal vestlusel on kustutamisnupp) või konto sulgete. Kustutatud vestlus eemaldatakse kohe; varukoopiates olevad koopiad kaovad tavapärase varundustsükli käigus.",
              "Varukoopiad: kirjutatakse tavapärase varundustsükli käigus üle [30] päeva jooksul.",
              "Turva- ja päringulogid: meie teenusepakkujate määratud lühikese aja jooksul, tavaliselt mitte üle 90 päeva.",
              "Raamatupidamisdokumendid, kui Teenus on tasuline: 7 aastat, nagu nõuab Eesti raamatupidamise seadus.",
            ],
          },
        ],
      },
      {
        id: "rights",
        heading: "7. Teie õigused",
        body: [
          "Võite paluda meil anda teile oma isikuandmete koopia, neid parandada, kustutada, piirata nende kasutamist või edastada need teile või teisele teenusele masinloetavas vormingus. Võite esitada vastuväite andmete kasutamisele, mis põhineb meie õigustatud huvil.",
          "Kirjutage aadressil {email}. Vastame ühe kuu jooksul. Võime vajada kinnitust, et taotlus tuleb teilt.",
          "Samuti võite esitada kaebuse Andmekaitse Inspektsioonile (www.aki.ee) või oma ELi riigi järelevalveasutusele.",
        ],
      },
      {
        id: "security",
        heading: "8. Turvalisus",
        body: [
          "Kogu andmeside on krüpteeritud (HTTPS). Andmebaas on seadistatud nii, et iga konto näeb ja saab muuta ainult oma ettevõtte andmeid. Sisselogimine toimub ühekordsete e-posti linkidega, seega pole paroole, mida varastada. Juurdepääs tootmissüsteemidele on ainult neil, kes seda vajavad.",
          "Isikuandmetega seotud rikkumise korral teatame sellest Andmekaitse Inspektsioonile 72 tunni jooksul, kui seadus seda nõuab, ja teile põhjendamatu viivituseta, kui rikkumine põhjustab tõenäoliselt teile suurt ohtu.",
        ],
      },
      {
        id: "cookies",
        heading: "9. Küpsised",
        body: ["Kasutame ainult küpsiseid, mida Teenus toimimiseks vajab. Vaadake küpsiste teavet."],
      },
      {
        id: "age",
        heading: "10. Vanus",
        body: ["Teenus on mõeldud ettevõtetele ega ole mõeldud alla 18-aastastele."],
      },
      {
        id: "changes",
        heading: "11. Poliitika muutmine",
        body: [
          "Kui muudame seda poliitikat olulisel viisil, teatame sellest Teenuses või e-posti teel enne muudatuse jõustumist. Ülaosas olevad kuupäev ja versioon näitavad, milline tekst kehtib.",
        ],
      },
    ],
  },

  cookies: {
    title: "Küpsiste teave",
    summary:
      "Kasutame ainult küpsiseid, mida Teenus toimimiseks vajab: et hoida teid sisselogituna ning jätta meelde teie keel ja teema. Analüütika-, reklaami- ega jälgimisküpsiseid ei ole, seega me küpsiste bännerit ei näita.",
    sections: [
      {
        id: "what",
        heading: "1. Kasutatavad küpsised",
        body: [
          {
            list: [
              "sb-…-auth-token (ja …-code-verifier): hoiab teid sisselogituna pärast sisselogimislingi avamist. Selle seab meie sisselogimise teenusepakkuja Supabase. Kehtib, kuni logite välja või seanss aegub.",
              "lang: jätab meelde teie valitud keele. Kehtib üks aasta.",
              "theme: jätab meelde, kas valisite heleda või tumeda teema. Kehtib üks aasta.",
            ],
          },
          "Need küpsised on hädavajalikud teie soovitud teenuse osutamiseks või jätavad meelde teie enda tehtud valiku, seega ei nõua seadus nende jaoks teie nõusolekut.",
        ],
      },
      {
        id: "not",
        heading: "2. Mida me ei kasuta",
        body: [
          "Me ei kasuta analüütika-, reklaami-, sotsiaalmeedia- ega muid jälgimisküpsiseid ega luba kolmandatel isikutel meie saidi kaudu küpsiseid seada. Meie fondi edastatakse meie enda serverist, seega teie brauser ei võta ühendust Google Fontsiga.",
          "Kui soovime kunagi lisada küpsiseid, mis ei ole hädavajalikud, küsime enne teie nõusolekut ja uuendame seda teavet.",
        ],
      },
      {
        id: "control",
        heading: "3. Teie kontroll",
        body: [
          "Saate küpsiseid oma brauseri seadetes kustutada või blokeerida. Kui blokeerite sisselogimisküpsise, ei saa te sisse logida.",
          "Küsimused: {email}.",
        ],
      },
    ],
  },
};
