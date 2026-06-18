export function trackListing(platform, address){
  console.log("Опубликовано на", platform, "объект:", address);
}
export function trackLead(leadId, address, stage, revenue){
  console.log("Лид:", leadId, "Этап:", stage, "Доход:", revenue);
}
export async function generateReport(){
  console.log("Генерация отчета...");
}