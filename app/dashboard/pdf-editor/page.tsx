import { redirect } from "next/navigation";

/* PDF Editor moved to the standalone full-page route /pdf-editor
   (no dashboard sidebar). Keep the old path working. */
export default function PdfEditorRedirectPage() {
  redirect("/pdf-editor");
}
