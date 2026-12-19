import { PreviewProvider } from "@/components/media/PreviewCard";

export default function Template({ children }: { children: React.ReactNode }) {
  return <PreviewProvider>{children}</PreviewProvider>;
}
