import { redirect } from "next/navigation";

/**
 * Task 011: la pagina della cronologia non c'è più; la vecchia rotta porta alla
 * home. I dati di visione (`progress`) restano: servono a Continua a guardare,
 * ai progressi degli episodi e all'activity calendar.
 */
export default function HistoryPage() {
  redirect("/");
}
