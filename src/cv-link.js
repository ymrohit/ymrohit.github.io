import release from "../scripts/cv-release.json" with { type: "json" };

// A browser may cache the stable PDF address for hours. Change only the
// query string on a new PDF so saved links and the download name still work.
export const cvPdf = "/rohit-yelukati-mahendra-cv.pdf?v=" + release.pdf.slice(0, 12);
