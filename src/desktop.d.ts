interface Window {
  desktop?: {
    display(): Promise<{mode:string;size:string;sizes:string[]}>;
    apply(value:{mode:string;size:string}):Promise<boolean>;
    quit():Promise<void>;
    store():Promise<void>;
  };
}
