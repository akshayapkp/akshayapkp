import { redirect } from "next/navigation";

// PDF Tool removed (replaced by PDF Editor); old links land there.
export default function Page() {
  redirect("/pdf-editor");
}
