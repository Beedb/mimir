declare module 'mammoth/mammoth.browser.min.js' {
  interface Result {
    value: string;
    messages: { type: string; message: string }[];
  }
  interface Options {
    ignoreEmptyParagraphs?: boolean;
    externalFileAccess?: boolean;
    idPrefix?: string;
  }
  const mammoth: {
    convertToHtml(input: { arrayBuffer: ArrayBuffer }, options?: Options): Promise<Result>;
    extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<Result>;
  };
  export default mammoth;
}
