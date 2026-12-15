import Link from "next/link";
import { AvatarEditor } from "@/components/profile/AvatarEditor";
import { DisplayNameForm, PasswordForm } from "@/components/profile/ProfileForms";
import { Section } from "@/components/media/Section";
import { requireUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";

/** Modifica profilo (task 006): nick, password, immagine (solo nel browser). */
export default async function EditProfilePage() {
  const user = await requireUser();
  const name = getDisplayName(user.id, user.username);
  return (
    <div className="space-y-8">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Modifica profilo</h1>
        <Link href="/profile" className="text-sm hover:underline">
          ← Torna al profilo
        </Link>
      </div>
      <Section id="e-avatar" title="Immagine profilo">
        <AvatarEditor userId={user.id} name={name} />
      </Section>
      <Section id="e-name" title="Nick">
        <DisplayNameForm value={name} />
      </Section>
      <Section id="e-password" title="Password">
        <PasswordForm />
      </Section>
    </div>
  );
}
