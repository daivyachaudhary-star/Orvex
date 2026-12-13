import type { LegalContent } from "../types";

/**
 * English: the source text. et.ts and ru.ts must have the same documents, the same section ids
 * in the same order, and the same placeholders (a test checks it).
 * Placeholders: {company} {regCode} {address} {email}, filled from company.ts.
 */
export const en: LegalContent = {
  terms: {
    title: "Terms of Service",
    summary:
      "Orvex is a tool for businesses, not consumers. Its simulations are estimates built from your numbers and our assumptions: they are not predictions and not professional advice, and you decide what to do with them. Our liability is limited as far as Estonian law allows.",
    sections: [
      {
        id: "who",
        heading: "1. Who we are",
        body: [
          "Orvex (the \"Service\") is provided by {company}, registry code {regCode}, address {address} (\"we\", \"us\"). You can reach us at {email}.",
          "These Terms are a contract between us and the business that uses the Service (\"you\"). They apply from the moment you accept them when you first sign in.",
        ],
      },
      {
        id: "business-only",
        heading: "2. For businesses only",
        body: [
          "The Service is only for businesses: companies, sole traders and other organisations acting in the course of their trade. It is not offered to consumers.",
          "By accepting these Terms you confirm that you use the Service for a business and that you are allowed to accept these Terms on its behalf.",
        ],
      },
      {
        id: "service",
        heading: "3. What the Service does",
        body: [
          "You describe your business and then try out changes, such as different opening hours or staffing. The Service runs simulations and shows a range of possible outcomes.",
          "Every number is labelled by where it came from: verified data, information you gave us, our assumptions, or a simulation. An AI assistant may help explain results; it is always labelled as AI.",
        ],
      },
      {
        id: "estimates",
        heading: "4. Estimates, not predictions or advice",
        body: [
          "Simulations are models. They depend on the numbers you enter and on assumptions that may not fit your business. A simulation shows a range of plausible outcomes; the real result can fall outside that range.",
          "Values marked \"Assumed\" are generic starting points and have not been checked against your business. Replace them with your own numbers wherever you can.",
          "Nothing in the Service is financial, accounting, tax, legal, employment or other professional advice. Before you make an important decision, check it with a qualified adviser.",
          "We do not promise any result, such as higher revenue, lower costs or profit. You alone decide what to do, and you are responsible for your decisions and their consequences.",
        ],
      },
      {
        id: "ai",
        heading: "5. The AI assistant",
        body: [
          "When you use the AI assistant you are talking to software, not a person. Its answers are generated automatically and can be wrong or incomplete, even though it is built to use the Service's own calculations. Check anything important before you rely on it.",
          "Do not enter special categories of personal data (such as health information) or other people's personal details into the assistant unless the Service asks for them.",
        ],
      },
      {
        id: "account",
        heading: "6. Your account",
        body: [
          "You sign in with a link sent to your email address. Keep access to that mailbox secure: anyone who can read it can sign in as you. Tell us at once if you think someone else has used your account.",
          "Give us accurate information and keep it up to date. You are responsible for what is done through your account.",
        ],
      },
      {
        id: "your-data",
        heading: "7. Your data",
        body: [
          "The information you enter remains yours. You allow us to store, process and display it only to provide the Service to you, to keep it secure, and to meet our legal obligations.",
          "You are responsible for the accuracy of what you enter and for having the right to enter it.",
          "We do not sell your data. We do not use your business data for any other purpose, including training AI models, unless you agree to it first.",
          "You can ask for a copy of your data in a common machine-readable format at any time.",
        ],
      },
      {
        id: "processing",
        heading: "8. Personal data we process on your behalf",
        body: [
          "If what you enter includes personal data about other people (for example staff rotas or wages of identifiable employees), you are the controller of that data and we process it on your behalf as a processor under Article 28 of the GDPR. In that case we:",
          {
            list: [
              "process it only to provide the Service and on your documented instructions, which are these Terms and your use of the Service;",
              "make sure everyone who can access it is bound by confidentiality;",
              "protect it with appropriate technical and organisational measures (see the Privacy Policy, section \"Security\");",
              "use only the sub-processors listed in the Privacy Policy, tell you in advance of any new one, and let you object; if we cannot resolve your objection you may stop using the Service;",
              "help you answer requests from the people concerned and meet your own security and breach-notification duties;",
              "tell you without undue delay after we become aware of a personal data breach affecting that data;",
              "delete it, or return it if you ask, when you stop using the Service, unless the law requires us to keep it;",
              "give you the information you need to show that these duties are met, and allow reasonable audits with reasonable notice.",
            ],
          },
          "You confirm that you have a lawful basis to enter that data and that you have told the people concerned as the law requires.",
        ],
      },
      {
        id: "acceptable-use",
        heading: "9. Acceptable use",
        body: [
          "You must not:",
          {
            list: [
              "break the law or anyone's rights through the Service;",
              "try to get into accounts or data that are not yours, or test, probe or overload our systems;",
              "upload malware or harmful code;",
              "copy, scrape or resell the Service, or reverse-engineer it except where the law allows.",
            ],
          },
          "We may suspend access if we reasonably believe these rules are broken. We will tell you why unless the law or security prevents it.",
        ],
      },
      {
        id: "fees",
        heading: "10. Fees",
        body: [
          "The Service is currently free while it is in early access.",
          "If we introduce fees, we will tell you the price and terms at least 30 days in advance. Nothing is charged unless you agree to the paid plan. Prices will be shown without VAT unless stated otherwise.",
        ],
      },
      {
        id: "availability",
        heading: "11. Availability and changes to the Service",
        body: [
          "The Service is at an early stage. We work to keep it available and correct, but we provide it \"as is\" and \"as available\", without any guarantee that it will be uninterrupted, error-free or fit for a particular purpose.",
          "We may change, add or remove features. If we remove something important you use, we will tell you in good time.",
        ],
      },
      {
        id: "ip",
        heading: "12. Intellectual property",
        body: [
          "We own the Service, its software, models and design. You get a non-exclusive, non-transferable right to use it for your business while these Terms apply.",
          "You own your data and the decisions you make. If you send us suggestions, we may use them without obligation to you.",
        ],
      },
      {
        id: "liability",
        heading: "13. Limitation of liability",
        body: [
          "We are not liable for indirect or consequential loss, including lost profit, lost revenue, lost savings, loss of goodwill, or loss arising from business decisions you make based on the Service.",
          "Our total liability for all claims in any 12-month period is limited to the higher of the fees you paid us in that period or 100 euros.",
          "These limits do not apply where we caused damage intentionally or through gross negligence, or where Estonian law does not allow liability to be limited.",
        ],
      },
      {
        id: "your-responsibility",
        heading: "14. Your responsibility",
        body: [
          "If someone makes a claim against us because of data you entered without the right to do so, or because you broke these Terms, you will compensate us for the reasonable costs and losses this causes us.",
        ],
      },
      {
        id: "ending",
        heading: "15. Ending the contract",
        body: [
          "You can stop using the Service and ask us to delete your account at any time by writing to {email}.",
          "We may end the contract with 30 days' notice, or at once if you seriously break these Terms.",
          "When the contract ends we delete your data within 30 days, unless the law requires us to keep part of it. Before that you can ask for a copy.",
        ],
      },
      {
        id: "changes",
        heading: "16. Changes to these Terms",
        body: [
          "We will tell you about important changes at least 30 days before they take effect, in the Service or by email, unless a change is required by law sooner. We will ask you to accept the new version before you continue, and we keep a record of which version you accepted and when.",
          "If you do not agree to a change, you can stop using the Service before it takes effect.",
        ],
      },
      {
        id: "law",
        heading: "17. Law and disputes",
        body: [
          "These Terms are governed by the law of the Republic of Estonia.",
          "We will first try to settle any disagreement with you by talking. If that fails, disputes are decided by Harju County Court (Harju Maakohus) in Tallinn, unless the law requires another court.",
        ],
      },
      {
        id: "other",
        heading: "18. Other terms",
        body: [
          "These Terms are available in English, Estonian and Russian. If the versions differ, the English version applies.",
          "If part of these Terms is invalid, the rest still applies. If we do not enforce a right straight away, we do not give it up. Neither side is liable for failures caused by events outside its reasonable control.",
          "We may transfer this contract to a company that takes over the Service, and we will tell you if we do. You may transfer it only with our written agreement.",
        ],
      },
    ],
  },

  privacy: {
    title: "Privacy Policy",
    summary:
      "We collect as little personal data as we can: mainly your email address and the business information you choose to enter. Your data is stored in the EU. We do not sell it, we do not use it for advertising, and we use no tracking cookies.",
    sections: [
      {
        id: "controller",
        heading: "1. Who is responsible",
        body: [
          "{company}, registry code {regCode}, address {address}, is the controller of the personal data described in this policy. Contact us about privacy at {email}.",
        ],
      },
      {
        id: "roles",
        heading: "2. Two roles",
        body: [
          "For your account and your use of the Service, we decide how personal data is used, so we are the controller.",
          "If you enter personal data about other people as part of your business information (for example staff details), your business is the controller of that data and we only process it on your behalf. The rules for that are in section 8 of the Terms of Service.",
        ],
      },
      {
        id: "data",
        heading: "3. What we collect",
        body: [
          {
            list: [
              "Account: your email address and the dates you signed up and signed in.",
              "Record of acceptance: which versions of the Terms and this policy you accepted, when, and in which language.",
              "Business information you enter: for example your business name, type, country, opening hours, prices, staffing and costs. This is usually about a business, not a person, but it can be personal data if you are a sole trader or if it identifies individual staff.",
              "Technical data: your IP address, browser type and request times, which our providers record briefly for security and to deliver the pages.",
              "Your settings: your language and light or dark theme, kept in cookies on your device.",
              "Your conversations with the assistant CHRONOS: every question you ask and every answer, with the simulations and charts shown in it. We keep them so you can reopen a conversation and carry on. Only you can see your conversations, and you can delete any of them at any time. Also emails you send us.",
            ],
          },
          "We do not ask for, and you should not enter, special categories of data such as health information. We do not collect payment card data.",
        ],
      },
      {
        id: "purposes",
        heading: "4. Why we use it and on what legal basis",
        body: [
          {
            list: [
              "To provide the Service: create your account, sign you in, store your business information and run simulations. Basis: performing our contract with you (GDPR Article 6(1)(b)).",
              "To keep the Service secure and fix faults. Basis: our legitimate interest in a safe, working service (Article 6(1)(f)).",
              "To keep a record of which Terms you accepted. Basis: our legitimate interest in being able to show what was agreed (Article 6(1)(f)).",
              "To tell you about changes to the Service or these documents. Basis: our contract with you (Article 6(1)(b)).",
              "To meet legal obligations, such as accounting rules once the Service is paid. Basis: legal obligation (Article 6(1)(c)).",
            ],
          },
          "We do not send marketing emails unless you agree to them. We do not make decisions about you that have legal or similarly significant effects by automated means only.",
        ],
      },
      {
        id: "processors",
        heading: "5. Where your data is kept and who helps us",
        body: [
          "We use these providers (sub-processors). Each is bound by a data processing agreement.",
          {
            list: [
              "Supabase: database, sign-in and sign-in emails. Data is stored in the EU (Ireland).",
              "Our hosting provider [to be confirmed, e.g. Vercel Inc.]: runs the website and receives requests, including IP addresses.",
              "Our AI provider [to be named before the AI assistant is launched]: receives only what is needed to answer a question you ask the assistant, and does not use it to train its models.",
            ],
          },
          "Some providers are companies based outside the European Economic Area or may access data from there. Where that happens, the transfer is protected by the European Commission's standard contractual clauses or by an adequacy decision, such as the EU-US Data Privacy Framework.",
          "We will update this list before adding a new provider.",
          "Finding your business at sign-up: when you reach \"Is this you?\", the business name and town you typed are sent to the Estonian e-Business Register (Centre of Registers and Information Systems, Estonia) and to OpenStreetMap's search service (OpenStreetMap Foundation, United Kingdom, covered by an EU adequacy decision), and to Google Places only if we have turned it on. They receive those words and our server's address, never your email. These are public sources we search, not processors acting for us. We store only what you pick: the company's legal name, registry code and registered address, and each place's name, address, map position and map reference. A sole trader's business name can be a person's name; it comes from a public register.",
        ],
      },
      {
        id: "retention",
        heading: "6. How long we keep it",
        body: [
          {
            list: [
              "Account, business information and acceptance records: while you have an account, then deleted within 30 days of you closing it.",
              "Conversations with CHRONOS: until you delete them (each conversation has a delete button) or close your account. A deleted conversation is removed at once; copies in backups disappear in the normal backup cycle.",
              "Backups: overwritten in the normal backup cycle, within [30] days.",
              "Security and request logs: for the short periods set by our providers, normally no more than 90 days.",
              "Accounting records, once the Service is paid: 7 years, as Estonian accounting law requires.",
            ],
          },
        ],
      },
      {
        id: "rights",
        heading: "7. Your rights",
        body: [
          "You can ask us to give you a copy of your personal data, correct it, delete it, limit how we use it, or send it to you or another service in a machine-readable format. You can object to use based on our legitimate interests.",
          "Write to {email}. We answer within one month. We may need to confirm that the request comes from you.",
          "You can also complain to the Estonian Data Protection Inspectorate (Andmekaitse Inspektsioon, www.aki.ee) or the authority in your own EU country.",
        ],
      },
      {
        id: "security",
        heading: "8. Security",
        body: [
          "All traffic is encrypted (HTTPS). The database is set up so that each account can see and change only its own business's data. Sign-in uses one-time email links, so there are no passwords to steal. Access to production systems is limited to the people who need it.",
          "If a personal data breach happens, we will tell the Data Protection Inspectorate within 72 hours where the law requires it, and tell you without undue delay if the breach is likely to put you at high risk.",
        ],
      },
      {
        id: "cookies",
        heading: "9. Cookies",
        body: ["We only use cookies that the Service needs to work. See the Cookie Notice."],
      },
      {
        id: "age",
        heading: "10. Age",
        body: ["The Service is for businesses and is not meant for anyone under 18."],
      },
      {
        id: "changes",
        heading: "11. Changes to this policy",
        body: [
          "If we change this policy in a way that matters, we will tell you in the Service or by email before the change takes effect. The date and version at the top show which text is current.",
        ],
      },
    ],
  },

  cookies: {
    title: "Cookie Notice",
    summary:
      "We use only the cookies the Service needs to work: to keep you signed in and to remember your language and theme. No analytics, advertising or tracking cookies, so we do not show a cookie banner.",
    sections: [
      {
        id: "what",
        heading: "1. Cookies we use",
        body: [
          {
            list: [
              "sb-…-auth-token (and …-code-verifier): keeps you signed in after you open your sign-in link. Set by our sign-in provider, Supabase. Lasts until you sign out or the session expires.",
              "lang: remembers the language you chose. Lasts one year.",
              "theme: remembers whether you chose the light or dark theme. Lasts one year.",
            ],
          },
          "These cookies are strictly necessary for a service you asked for, or remember a choice you made yourself, so the law does not require your consent for them.",
        ],
      },
      {
        id: "not",
        heading: "2. What we do not use",
        body: [
          "We do not use analytics, advertising, social-media or other tracking cookies, and we do not let third parties set cookies through our site. Our font is served from our own server, so your browser does not contact Google Fonts.",
          "If we ever want to add cookies that are not strictly necessary, we will ask for your consent first and update this notice.",
        ],
      },
      {
        id: "control",
        heading: "3. Your control",
        body: [
          "You can delete or block cookies in your browser settings. If you block the sign-in cookie, you will not be able to sign in.",
          "Questions: {email}.",
        ],
      },
    ],
  },
};
