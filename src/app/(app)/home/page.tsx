// Home was merged into the Dashboard; old bookmarks land there.
import { redirect } from "next/navigation";

export default function HomePage() {
  redirect("/dashboard");
}
