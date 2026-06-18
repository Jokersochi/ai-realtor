import puppeteer from 'puppeteer';
import fs from 'fs';
import AiDialog from './ai_dialog.js';
import SalesCloser from './sales_closer.js';
import autoDocsCycle from './autoDocs.js';
import { trackListing, trackLead, generateReport } from './analytics.js';

const platforms = [
  { name: 'Avito', loginUrl: 'https://www.avito.ru/profile/login', postUrl: 'https://www.avito.ru/additem' },
  { name: 'Cian', loginUrl: 'https://www.cian.ru/login/', postUrl: 'https://www.cian.ru/sale/' },
  { name: 'Domklik', loginUrl: 'https://domklik.ru/login', postUrl: 'https://domklik.ru/add' }
];

if (!fs.existsSync('credentials.json')) {
  console.error(
    'Missing credentials.json. Copy credentials.example.json to credentials.json and add your login details (never commit credentials.json).'
  );
  process.exit(1);
}
const credentials = JSON.parse(fs.readFileSync('credentials.json', 'utf-8'));
const propertyData = JSON.parse(fs.readFileSync('propertyData.json', 'utf-8'));

async function login(page, url, email, password) {
  await page.goto(url);
  // пример ввода логина/пароля
  await page.type('input[name=email]', email);
  await page.type('input[name=password]', password);
  await page.click('button[type=submit]');
  await page.waitForTimeout(3000); // имитация ожидания
}

async function publishListing(page, url, data) {
  await page.goto(url);
  await page.waitForTimeout(1000);
  // Пример имитации заполнения формы
  await page.type('#address', data.address);
  await page.type('#price', data.price.toString());
  // загрузка фото
  for(let photo of data.photos){
    const [fileChooser] = await Promise.all([
      page.waitForFileChooser(),
      page.click('#upload-photo-button'),
    ]);
    await fileChooser.accept([photo]);
  }
  await page.click('#submit');
  await page.waitForTimeout(2000);
}

async function checkNewLeads(){
  // заглушка – возвращаем пример лида
  return [{
    id: 1,
    message: "Интересует объект",
    contact: "client@example.com",
    data: { buyerName: "Иван Иванов", readyToPay: true, stage: "lead", revenue: 0 }
  }];
}

async function sendMessage(contact, message){
  console.log("Отправка сообщения", contact, message);
}

async function main() {
  const browser = await puppeteer.launch({ headless: false });
  const page = await browser.newPage();
  const ai = new AiDialog();
  const closer = new SalesCloser();

  for(const platform of platforms){
    const { email, password } = credentials[platform.name];
    await login(page, platform.loginUrl, email, password);
    await publishListing(page, platform.postUrl, propertyData);
    trackListing(platform.name, propertyData.address);
  }

  while(true){
    const incoming = await checkNewLeads();
    for(const lead of incoming){
      let reply = ai.handle(lead.message, lead.data);
      reply = closer.dojim(reply, lead.data);
      await sendMessage(lead.contact, reply);
      if(lead.data.readyToPay){
        await autoDocsCycle(lead.data, propertyData, propertyData.price*0.05);
      }
      trackLead(lead.id, propertyData.address, lead.data.stage, lead.data.revenue);
    }
    await generateReport();
    await new Promise(r=>setTimeout(r,5000));
  }
}
main();