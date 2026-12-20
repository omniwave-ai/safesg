import notices from "../data/notices.json" with { type: "json" };
import { readerSummary } from "./reading.js";

// Only edit the matching wording in the reader's view. A revised passage from
// the register takes precedence, and the saved record keeps its original text.
const passages = {
  "SG-0001": [
    "Open Government Products said the sessions involved 38,679 vehicle numbers.",
    "Open Government Products said the exposed parking sessions covered 38,679 vehicle numbers.",
  ],
  "SG-0002": [
    "The services share a membership system. Sgcarmart told members that someone accessed customer information. Potentially affected fields included contact details, birth dates and vehicle registrations.",
    "Sgcarmart told members that someone accessed customer information in the membership system it shares with MyCarForum. This may have included contact details, birth dates and vehicle registrations.",
  ],
  "SG-0003": [
    "A former service provider kept a backup of app records through April 2022, including names, email addresses, phone numbers and encrypted passwords.",
    "A former service provider kept a backup of Koufu Eat app records dating up to April 2022. It included names, email addresses, phone numbers and encrypted passwords.",
  ],
  "SG-0004": [
    "The affected support environment held flight bookings including passport details. The group said critical airport systems and card and banking details were unaffected. The number of Singapore residents affected was not established in these sources.",
    "The booking records in Changi’s support system included passport details. Changi Airport Group said critical airport systems, card details and banking information were unaffected. It gave no separate count for Singapore residents.",
  ],
  "SG-0007": [
    "The operator confirmed database access. The filing did not establish which personal details were viewed.",
    "The Assembly Place confirmed that someone accessed the database. Its filing did not establish which personal details, if any, were viewed.",
  ],
  "SG-0008": [
    "The telco listed NRIC numbers, addresses and birth dates among the affected information. It said card and banking details were outside the breach.",
    "Zero1 said the breach exposed NRIC numbers, addresses and birth dates. Card and banking details were unaffected, it said.",
  ],
  "SG-0011": [
    "Investigators confirmed access to the portal but could not determine whether personal data was retrieved.",
    "Investigators confirmed that someone accessed the portal but could not tell whether they retrieved any personal data.",
  ],
  "SG-0012": [
    "The retailer notified customers on 8 November. The public report followed on 13 November. Potentially affected details included delivery addresses and purchase information.",
    "Our Second Nature notified customers on 8 November, before the public report on 13 November. Delivery addresses and purchase information may have been exposed.",
  ],
  "SG-0013": [
    "The agency said staff names, NRIC numbers and contact information may have been accessed.",
    "The Agency for Integrated Care said someone may have accessed staff names, NRIC numbers and contact information.",
  ],
  "SG-0015": [
    "A small subset of records included allergy profiles and other health information.",
    "A small share of records also included allergy profiles and other health information.",
  ],
  "SG-0016": [
    "The publisher reported incidents across five systems. Names, email, phone and mailing details were involved. It excluded payment and account access information.",
    "SPH Media reported incidents across five systems. It said the exposed information included names, email addresses, phone numbers and mailing details. It ruled out payment and account access information.",
  ],
  "SG-0017": [
    "The incident involved the Primary Care Plan portal. Names, FINs, birth dates and phone numbers were among the affected fields. The provider excluded health and financial details.",
    "The affected records on the Primary Care Plan portal included names, FINs, birth dates and phone numbers. Fullerton Health said health and financial details were unaffected.",
  ],
  "SG-0018": [
    "The telco described exposure of NRIC or FIN numbers and customer contact details.",
    "M1 said the breach exposed customers’ NRIC or FIN numbers and contact details.",
  ],
  "SG-0019": [
    "The provider reported unauthorised access involving names, passport or identity numbers and emergency contact details. The cited statement gave no affected user count.",
    "Doctor Anywhere reported unauthorised access to names, passport or identity numbers and emergency contact details. It did not say how many users were affected.",
  ],
  "SG-0020": [
    "Names, itineraries and booking references were accessed. For about 620 bookings, additional details such as travel documents and frequent flyer numbers may also have been accessed.",
    "Someone accessed passengers’ names, itineraries and booking references. For about 620 bookings, they may also have accessed travel documents and frequent flyer numbers.",
  ],
  "SG-0021": [
    "The specific fields involved varied by customer.",
    "The details varied by customer.",
  ],
  "SG-0022": [
    "The company identified possible exposure of bank account details for seven members and a diagnosis for one.",
    "The company said the breach may also have exposed bank account details for seven members and a diagnosis for one.",
  ],
  "SG-0023": [
    "The telco said names, identity numbers, contact details and dates of birth were involved. Its notice excluded credit card and bank account information.",
    "SIMBA said the breach involved names, identity numbers, contact details and dates of birth. It said credit card and bank account information was unaffected.",
  ],
  "SG-0025": [
    "The extent of personal information accessed remained unclear.",
    "It remained unclear how much personal information, if any, someone accessed.",
  ],
  "SG-0026": [
    "It identified possible exposure of order history, contact information and partial card details. Full card numbers and security codes were excluded.",
    "It said order histories, contact information and partial card details may have been exposed. Full card numbers and security codes were unaffected.",
  ],
  "SG-0028": [
    "The Singapore-based operator acknowledged an incident. Reports about student information had not been independently confirmed by the company.",
    "Singapore-based Global Schools Foundation acknowledged an incident but had not independently confirmed the reports about student information.",
  ],
  "SG-0029": [
    "It later excluded banking, photos and development records. Potentially involved fields included pupil IDs and parent contact details.",
    "It later ruled out banking details, photos and development records. Pupil IDs and parents’ contact details may have been involved.",
  ],
  "SG-0030": [
    "The Singapore share was not established.",
    "The number of people affected in Singapore is unknown.",
  ],
  "SG-0031": [
    "The PDPC subsequently counted 147,110 people affected, including about 1,935 NRIC numbers. Early reporting used a rounded count of customer records.",
    "The PDPC counted 147,110 people affected. The records included about 1,935 NRIC numbers. Early reports gave a rounded count of customer records.",
  ],
  "SG-0032": [
    "The PDPC dates initial access to around 21 September 2022. COURTS dates the ransomware disruption to 26 September. It notified affected employees but did not notify affected customers. It found no evidence of data being downloaded or made public.",
    "COURTS notified affected employees. The PDPC says the company did not notify affected customers. The PDPC traced the initial access to around 21 September 2022. COURTS said the ransomware disruption began on 26 September. It found no evidence that anyone downloaded the data or made it public.",
  ],
  "SG-0034": [
    "The figure relates to the data in scope, not a count of records proven to have been copied.",
    "The figure covers people in the affected files. It is unclear how many records, if any, someone copied.",
  ],
  "SG-0036": [
    "Student data was excluded. Applicant records included contact details and employment history, with bank account numbers present for 46 applicants.",
    "The breach affected job applicants’ records. Student data was unaffected. The records included contact details and employment history, plus bank account numbers for 46 applicants.",
  ],
  "SG-0039": [
    "The penalty applied to SESAMi. The decision also issued directions to its subsidiary Abecha.",
    "It penalised SESAMi and issued directions to its subsidiary Abecha.",
  ],
  "SG-0040": [
    "The PDPC established that records for 336,759 people were subject to unauthorised access. Information included passport and identity document images. The case dates back to December 2023.",
    "The PDPC found that someone accessed records for 336,759 people without permission. The records included images of passports and identity documents. The case dates back to December 2023.",
  ],
  "SG-0041": [
    "The retailer became aware of the incident in May 2023. The database included names, email addresses and dates of birth, with shipping or billing addresses for a subset.",
    "Goldheart learnt of the incident in May 2023. The database included customers’ names, email addresses and dates of birth. Some records also contained shipping or billing addresses.",
  ],
  "SG-0042": [
    "These groups are listed separately to avoid assuming they contain distinct people.",
    "The groups may overlap.",
  ],
  "SG-0045": [
    "An unauthorised party downloaded data held by a service provider.",
    "Customer details were downloaded from a service provider without permission.",
  ],
  "SG-0046": [
    "Data was extracted from a service provider’s booking system used by Chan Brothers Travel and Chan’s World Holidays. The details vary by customer and may include passport details, email addresses and phone numbers.",
    "The data was taken from a booking system that a provider ran for Chan Brothers Travel and Chan’s World Holidays. The information varies by customer and may include passport details, email addresses and phone numbers.",
  ],
  "SG-0047": [
    "Reliance Advisory Services, which checked votes at Secura’s general meetings, reported that some documents were taken from its Microsoft 365 environment and published.",
    "Reliance Advisory Services checked votes at Secura’s general meetings. It said someone took documents from its Microsoft 365 system and published them.",
  ],
  "SG-0048": [
    "Asia Pacific Breweries Singapore detected unauthorised access to cloud storage on 4 December. Someone downloaded data, but the company could not confirm whether the download included personal information. It contacted potentially affected customers and notified the PDPC.",
    "Asia Pacific Breweries Singapore could not confirm whether the data downloaded from cloud storage included personal information. The company detected the unauthorised access on 4 December. It contacted potentially affected customers and notified the PDPC.",
  ],
  "SG-0049": [
    "Fewer than 20 customers also had uploaded documents leaked. The total number affected is unknown.",
    "The breach also exposed documents that fewer than 20 customers had uploaded. The total number of customers affected is unknown.",
  ],
  "SG-0050": [
    "Seedly detected unauthorised access on 15 December. The records included names, email addresses and phone numbers. For some users who had linked bank or insurance accounts, the data also included balances, transactions and, in some cases, account numbers or masked card details.",
    "Seedly detected unauthorised access on 15 December. The exposed records included users’ names, email addresses and phone numbers. For some people who linked bank or insurance accounts to the former expense tracker, the records also included balances, transactions and, in some cases, account numbers or masked card details.",
  ],
  "SG-0052": [
    "Beyond The Vines said someone downloaded Singapore shoppers’ information from Yotpo, its loyalty, referral and reviews provider. It included",
    "Beyond The Vines said someone downloaded Singapore shoppers’ information from Yotpo, which handles its loyalty programme, referrals and reviews. The download included",
  ],
  "SG-1301": [
    "The regulator estimated that the affected records covered about 300 people.",
    "The PDPC estimated that about 300 people were affected.",
  ],
  "SG-2005": [
    "The insurer said health and claims information was outside the affected data.",
    "It said health and claims information was unaffected.",
  ],
  "SG-2006": [
    "No Singapore count was established.",
    "The number of users affected in Singapore is unknown.",
  ],
  "SG-2008": [
    "About 1.5 million patients had personal particulars copied. Outpatient medication information was taken for a subset.",
    "An intruder copied the personal details of about 1.5 million patients. For some patients, this included information about their outpatient medication.",
  ],
  "SG-2010": [
    "The groups are recorded separately in the notice.",
    "The ministry listed the two groups separately.",
  ],
  "SG-2015": [
    "The Singapore share is unknown.",
    "The number of customers affected in Singapore is unknown.",
  ],
  "SG-2016": [
    "The figure covers customers potentially exposed by the link.",
    "The count includes customers whose information the link may have exposed.",
  ],
  "SG-2018": [
    "The Singapore share of the affected group was not established.",
    "There is no separate count for members based in Singapore.",
  ],
  "SG-2021": [
    "The count describes affected data and does not establish copying.",
    "It is unclear whether anyone copied those records.",
  ],
  "SG-2024": [
    "The PDPC later put the affected population at about 332,774.",
    "The PDPC later estimated that about 332,774 people were affected.",
  ],
  "SG-2025": [
    "The published figure should not be read as a count of residents.",
    "The figure counts hotel guests. It does not say how many lived in Singapore.",
  ],
  "SG-2031": [
    "The two figures describe different scopes and are kept separate.",
    "The figures cover different groups.",
  ],
  "SG-3084": [
    "The number of passengers on the partial printout could not be established.",
    "It is unclear how many passengers appeared on the partial printout.",
  ],
  "SG-3087": [
    "The decision describes over 165,000 recipients, which does not establish the number of people whose information was exposed.",
    "The PDPC found that the mailing disclosed over 165,000 ValueClub members’ details to other members. Some statements may have gone unread.",
  ],
  "SG-3101": [
    "Of 399,751 promotional emails sent on 17 December 2017, 120,747 included another customer’s name and mobile number. The PDPC counted 120,747 affected customers.",
    "The PDPC counted 120,747 affected customers. Of the 399,751 promotional emails sent on 17 December 2017, 120,747 showed another customer’s name and mobile number.",
  ],
  "SG-3122": [
    "The account count describes the scale of the change.",
    "The larger figure counts accounts changed by the update.",
  ],
  "SG-3189": [
    "The count spans the booking platform and does not establish a Singapore resident total.",
    "The count covers the entire booking platform. The number of Singapore residents affected is unknown.",
  ],
  "SG-3194": [
    "The listing does not establish that a sale occurred.",
    "It is unclear whether anyone bought the database.",
  ],
  "SG-3218": [
    "The regulator distinguished 153 people at risk from the 108 whose details were actually accessed by other users of the app.",
    "The PDPC identified 153 people at risk. Other app users accessed details about 108 of them.",
  ],
  "SG-3225": [
    "The regulator found that 4,817 customers had order data alone taken, 188 had card data alone taken and 556 had both types taken.",
    "The PDPC found that someone took only order details for 4,817 customers, only card details for 188 and both for 556.",
  ],
  "SG-3233": [
    "Exposure through the tracking service does not establish that others actually read all those details.",
    "It is unclear how much of that information others read through the tracking service.",
  ],
  "SG-3245": [
    "The regulator later identified approximately 898,791 individuals in the affected database. This concerned a system predating integration with Lazada.",
    "The PDPC later identified approximately 898,791 people in the database. The system predated RedMart’s integration with Lazada.",
  ],
  "SG-3263": [
    "An invoice was issued on paper carrying other customers’ personal information on the reverse.",
    "An invoice had other customers’ personal information printed on the back.",
  ],
  "SG-3305": [
    "A cumulative patient count may include repeated entries.",
    "The same patient may appear more than once in the total.",
  ],
  "SG-3330": [
    "Bank details were also involved for a subset of people.",
    "Some people’s records also included bank details.",
  ],
  "SG-3353": [
    "with files relating to 104 people.",
    "with files about 104 people.",
  ],
  "SG-3366": [
    "The company established that information posted online matched a file in its possession.",
    "The company confirmed that information posted online matched one of its files.",
  ],
  "SG-3407": [
    "The counts refer to emails, with no reliable total for people.",
    "These figures count emails. The number of people affected is unknown.",
  ],
  "SG-5132": [
    "The affected fields varied by user and the figure covers the platform’s users across markets.",
    "The details varied by user. The figure covers users across the platform’s markets.",
  ],
  "SG-5147": [
    "Up to 22,542 email addresses were exposed to collection.",
    "Someone could have collected up to 22,542 email addresses.",
  ],
  "SG-5163": [
    "The PDPC reports spam sent to 359,364 email addresses across the platform. The client counts in the same decision add up to 350,364. The difference of 9,000 remains unexplained.",
    "The PDPC reported spam sent to 359,364 email addresses across the platform. The figures for individual clients in the same decision add up to 350,364. The decision does not explain the difference of 9,000.",
  ],
  "SG-5170": [
    "The count describes the affected database and does not establish how much information was taken.",
    "That figure covers the database as a whole. It is unclear how much information anyone took.",
  ],
  "SG-5214": [
    "An information retrieval feature intended for counter staff became available to website users.",
    "Website users could use a lookup feature intended for counter staff.",
  ],
  "SG-5216": [
    "The PDPC found unauthorised access to and extraction of data on passengers who booked tickets online.",
    "The PDPC found that an unauthorised party accessed and took data on passengers who booked tickets online.",
  ],
  "SG-5243": [
    "The regulator distinguished the 652,564 customers whose data was taken from the larger number of people in the company’s databases.",
    "The PDPC found that an intruder took data on 652,564 customers. The company’s databases held information on a larger number of people.",
  ],
  "SG-5248": [
    "The figures describe different groups.",
    "The first figure counts people in the file. The second counts recipients.",
  ],
  "SG-5262": [
    "The PDPC assessed about 330,000 users as potentially exposed. The actual number accessed was unknown.",
    "The PDPC estimated that the app may have exposed details of about 330,000 users. It is unclear how many users had their details viewed.",
  ],
  "SG-5264": [
    "The count describes the applications covered.",
    "The figure covers applicants whose details were at risk.",
  ],
  "SG-5297": [
    "Investigators found extra registrations against the identities of workers who had purchased prepaid cards from the business.",
    "Investigators found additional registrations in the names of workers who had bought prepaid cards from the business.",
  ],
};

// These edits separate eligibility or exclusions from notification timing.
// Match the published notice exactly. New notices are shown unchanged.
const noticesByText = new Map([
  [
    "Former Koufu Eat app users with records up to April 2022.",
    [
      "",
      "The notice concerns former Koufu Eat app users with records up to April 2022.",
    ],
  ],
  [
    "Sgcarmart and MyCarForum members share a login.",
    ["", "Members use the same login for both services."],
  ],
  ["Zero1 customers identified by the operator.", []],
  ["People using MoneySmart in Singapore and Hong Kong.", []],
  [
    "Clients whose account opening or trading information was affected. The firm said it would contact them.",
    [
      "",
      "The firm said it would contact clients whose account opening or trading information was affected.",
    ],
  ],
  [
    "Seedly users, including some who linked accounts to the former expense tracker. Seedly emailed affected users on 18 December.",
    ["", "Seedly emailed affected users on 18 December."],
  ],
  [
    "Chan Brothers and Chan’s World Holidays customers. A customer email was dated 15 December.",
    ["", "A customer email was dated 15 December."],
  ],
  [
    "Shareholders listed on Secura’s depository register on 27 April 2023. Reliance Advisory Services said it would contact affected shareholders.",
    [
      "",
      "Reliance Advisory Services said it would contact affected shareholders on Secura’s 27 April 2023 register.",
    ],
  ],
  [
    "Drinkies.sg said it contacted people who may be affected. The date of the first customer notice is unknown.",
    ["", "The date of the first customer notice is unknown."],
  ],
  [
    "Patients whose records the employee looked up outside his duties. The reporting does not identify everyone affected.",
    ["", "The reports do not identify everyone affected."],
  ],
  [
    "The PDPC says PSGourmet notified affected people. The incident involved current and former employees and individual customers.",
    ["", "The PDPC says PSGourmet notified affected people."],
  ],
  [
    "The PDPC says Rotary Engineering notified affected people. The files concerned current and former employees.",
    ["", "The PDPC says Rotary Engineering notified affected people."],
  ],
  [
    "Diners at a subset of merchants using Atlas Kitchen.",
    [
      "The breach affected diners at some of the businesses that use Atlas Kitchen.",
    ],
  ],
  [
    "Check sessions on 12 December between midnight and 7.59 pm. Earlier parking history for one vehicle was also exposed.",
    [
      "Check parking sessions on 12 December between midnight and 7.59 pm. Earlier parking history for one vehicle was also exposed.",
    ],
  ],
  [
    "Some flights completed before 1 August 2026. Changi excluded flights completed on or after that date.",
    [
      "Changi says the breach concerned some flights completed before 1 August 2026. Flights completed on or after that date were unaffected.",
    ],
  ],
  [
    "Youth For Causes participants, mentors and others whose information was held in the portal or database.",
    [
      "The portal and its database held information on Youth For Causes participants, mentors and others.",
    ],
  ],
  [
    "Some Love, Bonito customers. The card-related risk concerns orders paid by card.",
    [
      "The possible exposure of card details concerns customers who paid by card.",
    ],
  ],
  [
    "Swee Lee customers in Singapore. The retailer emailed customers about the incident.",
    [
      "The breach affected Swee Lee customers in Singapore.",
      "Swee Lee emailed customers about the incident.",
    ],
  ],
  [
    "MyRepublic says it emailed affected current and former mobile customers on 17 December. Customers with broadband only were unaffected.",
    [
      "MyRepublic says customers with broadband only were unaffected.",
      "MyRepublic says it emailed affected current and former mobile customers on 17 December.",
    ],
  ],
  [
    "Customers of Robinsons’ R List loyalty programme. Robinsons emailed customers on 17 December.",
    [
      "This notice concerns members of Robinsons’ R List loyalty programme.",
      "Robinsons emailed customers on 17 December.",
    ],
  ],
  [
    "People who shopped with Beyond The Vines in Singapore. This may include online customers based abroad. The company emailed customers on 18 December.",
    [
      "The notice covers people who shopped with Beyond The Vines in Singapore. This may include online customers based abroad.",
      "The company emailed customers on 18 December.",
    ],
  ],
]);

export function incidentIntro(r) {
  const summary = readerSummary(r);
  const passage = passages[r.id];
  return passage ? summary.replace(passage[0], passage[1]) : summary;
}

export function audienceLine(r) {
  return noticesByText.get(notices[r.id]?.who)?.[0] ?? "";
}

export function remainingNotice(r, who) {
  if (!who) return "";
  if (who !== notices[r.id]?.who) return who;
  if (incidentIntro(r).includes(who)) return "";
  const sections = noticesByText.get(who);
  return sections ? (sections[1] ?? "") : who;
}
