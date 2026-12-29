'use strict';
// Read-only projections of the editor graph, also exercised by the Node tests.
const Experiments = (engine => {
  const key = engine.pair;
  function walk(g) {
    const frames=[];
    const result=engine.shortest(engine.near(g),g.start,g.end,false,frame=>{
      if(frames.at(-1)?.node===g.end)return;
      const path=[frame.node];
      while(frame.parents[path[0]])path.unshift(frame.parents[path[0]]);
      frames.push({...frame,path});
    });
    return {frames,result};
  }
  return {walk};
})(typeof module!=='undefined'?require('./engine.js'):Engine);
if(typeof module!=='undefined')module.exports=Experiments;
