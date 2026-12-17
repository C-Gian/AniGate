import { redirect } from "next/navigation";

/** Task 009: profilo e modifica profilo sono una pagina sola (nick e avatar sul posto, password nelle Impostazioni). */
export default function EditProfilePage() {
  redirect("/profile");
}
