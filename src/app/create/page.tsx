import type { Metadata } from "next";
import { CreateStudio } from "@/components/create/CreateStudio";

export const metadata: Metadata = {
  title: { absolute: "Create a Video with AI – Free, No Editor Needed | CodeLove Video Maker" },
  description:
    "Describe your video in one line. AI writes the script, characters speak it with AI voices, lip sync, captions and music, and you download an MP4 for Shorts, Reels and YouTube. Free, no watermark.",
  alternates: { canonical: "/create/" },
  openGraph: {
    title: "Create a Video with AI – Free | CodeLove Video Maker",
    description: "One line in, MP4 out: AI script, AI voices, captions and music. No editor needed.",
    url: "/create/",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
};

export default function CreatePage() {
  return <CreateStudio />;
}
