export default class SalesCloser{
  dojim(message, data){
    // Простая заглушка дожима
    if(data.readyToPay) return message + " Пожалуйста, внесите аванс 5%.";
    return message;
  }
}