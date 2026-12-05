// A font file imported from code is bundled as a file, and the import is its URL.
declare module "*.woff2" {
  const url: string;
  export default url;
}

// So is a sound file.
declare module "*.mp3" {
  const url: string;
  export default url;
}
declare module "*.wav" {
  const url: string;
  export default url;
}
