import { Suspense } from "react";
import { Editor } from "./editor";

export default function EditorPage() {
  return (
    <Suspense>
      <Editor />
    </Suspense>
  );
}
