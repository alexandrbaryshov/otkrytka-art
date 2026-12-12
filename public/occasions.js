/** @type {Array<[string, number, number, string]>} */
const fixed = [
  ["new-year",1,1,"Новый год"],
  ["christmas",1,7,"Рождество Христово"],
  ["old-new-year",1,14,"Старый Новый год"],
  ["students",1,25,"Татьянин день (День студенчества)"],
  ["valentine",2,14,"День всех влюблённых"],
  ["february-23",2,23,"День защитника Отечества"],
  ["march-8",3,8,"Международный женский день"],
  ["fools",4,1,"День смеха"],
  ["space",4,12,"День космонавтики"],
  ["labour-day",5,1,"Праздник Весны и Труда"],
  ["victory-day",5,9,"День Победы"],
  ["children",6,1,"День защиты детей"],
  ["russia",6,12,"День России"],
  ["family",7,8,"День семьи, любви и верности"],
  ["knowledge",9,1,"День знаний"],
  ["halloween",10,31,"Хэллоуин"],
  ["unity",11,4,"День народного единства"],
  ["constitution",12,12,"День Конституции Российской Федерации"],
  ["new-year-eve",12,31,"Канун Нового года"],
];

export function occasions(year) {
  // Orthodox Easter by Julian computus, converted to the Gregorian calendar.
  const moon = (19 * (year % 19) + 15) % 30;
  const weekday = (2 * (year % 4) + 4 * (year % 7) - moon + 34) % 7;
  const offset = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  const easter = new Date(year, 2, 22 + moon + weekday + offset);
  const maslenitsa = new Date(year, easter.getMonth(), easter.getDate() - 55);
  const dates = fixed.map(([id, month, day, label]) => ({id, label, date: new Date(year, month - 1, day)}));
  dates.push(
    {id:'easter', label:'Пасха', date:easter},
    {id:'maslenitsa', label:'Масленица', date:maslenitsa},
    {id:'fathers', label:'День отца', date:new Date(year, 9, 15 + (7 - new Date(year,9,1).getDay()) % 7)},
    {id:'mothers', label:'День матери', date:new Date(year, 10, 30 - new Date(year,10,30).getDay())},
  );
  return dates.sort((a,b) => a.date.getTime() - b.date.getTime());
}
