// The same module also registers the sicepat-pet custom element.
export const PetEngine: {
  create(rig:SVGSVGElement): {
    sample(action:string, seconds:number):void;
    resume():void;
    destroy():void;
  };
};
