import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Delta",
    short_name: "Delta",
    description: "Ton intelligence artificielle personnelle, avec une voix humaine.",
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#05070b",
    theme_color: "#05070b",
    icons: [
      { src: "/icones/delta-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/delta-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/delta-plein-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // "Partager avec Delta", from a photo, a web page or a file.
    share_target: {
      action: "/partage",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "titre",
        text: "texte",
        url: "lien",
        files: [{ name: "fichiers", accept: ["image/*", "application/pdf", ".pdf", "text/*", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".csv", ".md", ".txt"] }],
      },
    },
    shortcuts: [
      { name: "Ma journée", url: "/journee" },
      { name: "Mémoire", url: "/memoire" },
    ],
  };
}
