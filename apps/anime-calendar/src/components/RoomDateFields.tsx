"use client";
export const dateInputClass = "form-field h-[34px] min-w-0 w-full px-2 text-[13px] tabular-nums";
export function splitLocalDate(value: string) {
  const [date = "", time = ""] = value.split("T");
  return { date: date.split("-").reverse().join("."), time };
}
export function localDateInput(date: string, time: string) {
  return /^\d{2}\.\d{2}\.\d{4}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? date.split(".").reverse().join("-")+"T"+time : "";
}
export function RoomDateFields({ date,time,zone,title,onChange }: {
  date:string;time:string;zone:string;title:string;onChange:(date:string,time:string)=>void;
}) {
  const [year, month, day] = date.split(".").reverse().map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const instant = new Date(year, month - 1, day, hours, minutes);
  const offset = Number.isFinite(instant.getTime()) ? new Intl.DateTimeFormat("en", {timeZone: zone,timeZoneName:"shortOffset"})
    .formatToParts(instant).find(part=>part.type==="timeZoneName")?.value.replace("GMT","UTC") : undefined;
  return <fieldset className="min-w-0 space-y-2">
    <legend className="text-sm font-semibold">{title}</legend>
    <div className="grid grid-cols-[repeat(2,minmax(0,160px))] gap-2.5">
      <label className="grid min-w-0 gap-1 text-[13px]">Дата<input className={dateInputClass} inputMode="numeric" placeholder="дд.мм.гггг" maxLength={10} value={date}
        onChange={e=>{const digits=e.target.value.replace(/\D/g,"").slice(0,8);onChange([digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join("."),time);}}/></label>
      <label className="grid min-w-0 gap-1 text-[13px]">Время<input className={dateInputClass} type="time" value={time} onChange={e=>onChange(date,e.target.value)}/></label>
    </div>
    <p className="text-xs text-gray-300">Часовой пояс · {zone}{offset ? ` (${offset})` : ""}</p>
  </fieldset>;
}
