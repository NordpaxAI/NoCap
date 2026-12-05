import { isContactSpam, isSpamContent, isTooFast, MIN_FILL_MS } from "../lib/contact-spam";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

const now = 1_000_000_000_000;
const slow = String(now - 8_000);

const samples: { name: string; email: string; subject: string; message: string }[] = [
  {
    name: "JeremyNeowl",
    email: "godproverbsdaily@gmail.com",
    subject: "Read the news and earn $50,000,000 per month virtually",
    message:
      "Read the news and grasp opportunities for $50,000,000 per month https://telegra.ph/Read-the-latest-news-and-earn-50000000-in-a-month-Message-ID-660841-11-29",
  },
  {
    name: "Jems Mkt",
    email: "jems.rex@gmail.com",
    subject: "Can I send you a free website report? nocap-law.com",
    message:
      "I've been researching your industry and found your website. I noticed a few issues that may be hindering your potential ranking on Google and your ability to generate online inquiries and sales. Would you like me to send you a report? Either way, it is free of cost. Jems | Website Analyst",
  },
  {
    name: "Gemma Marshall",
    email: "gemmamarshall811@gmail.com",
    subject: "Manual Instagram growth for nocap-law.com",
    message:
      "You'll find the report and the trial here:\nhttp://instagrow.business/\nUnsubscribe here:\nhttp://instagrow.business/unsubscribe.php",
  },
  {
    name: "Amelia John",
    email: "ameliaseo355@gmail.com",
    subject: "Re:Get Found on Google, ChatGPT & Gemini Before",
    message: "We help businesses adapt with: SEO, AI Search Optimization, AEO, GEO, Local SEO.",
  },
  {
    name: "Joanna Riggs",
    email: "joannariggs3@gmail.com",
    subject: "nocap-law.com | Video",
    message:
      "I wondered if you'd ever thought about having an engaging video to explain what you do? Our prices start from just $195 (USD).",
  },
  {
    name: "EnriquePep",
    email: "ingeiiv7braun@mail.com",
    subject: "Mnfuhfiejfuwduqwdhuwdwuhdu huwfqwuhfbqwihqwife",
    message: "Jfeuwgduwefhw fuhefyugewfhqwyfuewu uwqduiqwhfqefhwduhwfe uwhidwdfefue nocap-law.com",
  },
  {
    name: "DonaldMed",
    email: "alan-baker424245242@gmx.com",
    subject: "Afjefjwkdjwfhwwjirwjfwjf fejwlkdwkjrerwkrwirej kwijifej",
    message: "Gfihudwgfyehjwowjifwhu fuehiqokewwfueiweqijwihrwu ifwiqdjwrhwijwijwirhwu nocap-law.com",
  },
];

for (const sample of samples) {
  assert(isSpamContent(sample.name, sample.email, sample.subject, sample.message), `should flag ${sample.name}`);
  assert(isContactSpam({ ...sample, formLoaded: slow, now }), `slow submit should still flag ${sample.name}`);
}

assert(isTooFast("", now), "missing timestamp is too fast");
assert(isTooFast("abc", now), "invalid timestamp is too fast");
assert(isTooFast(String(now - 1000), now), "1s fill is too fast");
assert(!isTooFast(String(now - MIN_FILL_MS), now), "exactly 3s is allowed");
assert(isTooFast(String(now + 120_000), now), "future timestamp is rejected");

const legit = {
  name: "Carla Pérez",
  email: "carla@example.com",
  subject: "Question about membership",
  message:
    "Hola, soy abogada en Madrid y me gustaría saber cómo solicitar la adhesión al Club. ¿Pueden indicarme el proceso y los plazos? Gracias.",
};
assert(!isSpamContent(legit.name, legit.email, legit.subject, legit.message), "legit Spanish inquiry must pass");
assert(isContactSpam({ ...legit, formLoaded: String(now - 500), now }), "legit but too fast is rejected");
assert(!isContactSpam({ ...legit, formLoaded: slow, now }), "legit slow submit must pass");

const oneLink = {
  ...legit,
  message: "I wrote a short note on our firm site: https://estudio-perez.es/nocap and would like to join.",
};
assert(!isSpamContent(oneLink.name, oneLink.email, oneLink.subject, oneLink.message), "a single URL is allowed");

console.log("contact-spam tests passed", { samples: samples.length });
