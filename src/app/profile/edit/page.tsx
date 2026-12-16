import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AvatarEditor } from "@/components/profile/AvatarEditor";
import { DisplayNameForm, PasswordForm } from "@/components/profile/ProfileForms";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";

/** Modifica profilo (task 006, aspetto task 007: una scheda per blocco): nick, password, immagine (solo nel browser). */
export default async function EditProfilePage() {
  const user = await requireUser();
  const name = getDisplayName(user.id, user.username);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-display-lg">Modifica profilo</h1>
        <Button asChild variant="ghost">
          <Link href="/profile">
            <ArrowLeft aria-hidden /> Torna al profilo
          </Link>
        </Button>
      </div>
      <Card role="region" aria-labelledby="e-avatar">
        <CardHeader>
          <CardTitle id="e-avatar">Immagine profilo</CardTitle>
          <CardDescription>Resta solo in questo browser: non va sul server né sugli altri dispositivi.</CardDescription>
        </CardHeader>
        <AvatarEditor userId={user.id} name={name} />
      </Card>
      <Card role="region" aria-labelledby="e-name">
        <CardHeader>
          <CardTitle id="e-name">Nick</CardTitle>
          <CardDescription>Il nome che vedi nell&apos;header e nel profilo, sincronizzato con gli altri dispositivi.</CardDescription>
        </CardHeader>
        <DisplayNameForm value={name} />
      </Card>
      <Card role="region" aria-labelledby="e-password">
        <CardHeader>
          <CardTitle id="e-password">Password</CardTitle>
          <CardDescription>Serve quella attuale.</CardDescription>
        </CardHeader>
        <PasswordForm />
      </Card>
    </div>
  );
}
