// Bounded recovery across source attempts; only meaningful playback resets the budget.
export const reconnectDelays=[1000,3000,8000,15000] as const;
export function createReconnectBudget(){
 let failures=0,progress=0;
 return {
  next(){return reconnectDelays[failures++]},
  advanced(seconds:number){if(seconds>0&&seconds<=3){progress+=seconds;if(progress>=15){failures=0;progress=0}}},
  reset(){failures=0;progress=0},
  interrupted(){progress=0},
 };
}
