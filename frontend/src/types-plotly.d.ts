declare module "plotly.js-basic-dist-min" {
  const Plotly: {
    react: (root: HTMLElement, data: any[], layout?: any, config?: any) => Promise<any>;
    purge: (root: HTMLElement) => void;
    Plots: {resize:(root:HTMLElement)=>Promise<any>};
  };
  export default Plotly;
}
