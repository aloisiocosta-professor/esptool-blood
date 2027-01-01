/** Browser stream ownership only. No serial permission, protocol retry, or I/O
 * outside the already-selected readable stream. Caller handles discontinuity by
 * invalidating buffered bytes, active packet reads, and connection generation.
 */
const TRANSIENT=new Set(['BufferOverrunError','FramingError','BreakError','ParityError']);
const LIMIT=100;
function named(name,message){const e=new Error(message);e.name=name;return e;}

/** Recover only a distinct replacement stream after a known read error or EOF.
 * All callbacks are synchronous and must not throw; onChunk/onDiscontinuity
 * throws are terminal (even if they happen to resemble a transient error).
 * stop() cancels an active reader without waiting on the driver's cancel promise.
 */
export function createReadStreamPump(port,{onChunk,onDiscontinuity,onEnd}){
  if(!port?.readable)throw Error('serial streams unavailable');
  if([onChunk,onDiscontinuity,onEnd].some(fn=>typeof fn!=='function'))throw TypeError('invalid stream pump callbacks');
  let stopping=false,reader,backoffWake;
  const backoff=()=>new Promise(resolve=>{
    const wake=()=>{clearTimeout(timer);backoffWake=undefined;resolve();};
    const timer=setTimeout(wake,1);backoffWake=wake;if(stopping)wake();
  });
  const done=(async()=>{
    let fault,emptyEpochs=0,stream=port.readable;
    try{
      while(!stopping&&stream){
        reader=stream.getReader();
        let readError,readFailed=false,received=false,emptyChunks=0;
        try{
          while(!stopping){
            let item;
            try{item=await reader.read();}
            catch(error){readFailed=true;readError=error;break;}
            if(stopping||item.done)break;
            if(!(item.value instanceof Uint8Array))throw TypeError('invalid serial chunk');
            if(!item.value.length){
              if(++emptyChunks>=LIMIT)throw named('SerialRecoveryLimit','too many empty serial chunks');
              await backoff();continue;
            }
            received=true;emptyChunks=0;onChunk(item.value);
          }
        }finally{
          const held=reader;reader=undefined;held.releaseLock();
        }
        if(stopping)break;
        if(readFailed&&(!(readError instanceof Error)&&!(readError instanceof DOMException)||!TRANSIENT.has(readError.name))){
          throw readError;
        }
        const next=port.readable;
        if(!next||next===stream){
          if(readFailed)throw readError;
          break;
        }
        emptyEpochs=received?0:emptyEpochs+1;
        if(emptyEpochs>=LIMIT)throw named('SerialRecoveryLimit','too many empty serial streams');
        onDiscontinuity(readFailed?readError:named('SerialStreamEnded','serial stream ended and was replaced'));
        if(stopping)break;
        await backoff();
        if(stopping)break;
        // Replacement may have changed again during the delay; never reacquire
        // an exhausted original stream or open a different device.
        const replacement=port.readable;
        if(!replacement||replacement===stream){
          if(readFailed)throw readError;
          break;
        }
        stream=replacement;
      }
    }catch(error){fault=error??named('SerialReadFailure','serial read failed without reason');}
    finally{onEnd(stopping?undefined:fault);}
  })();
  return Object.freeze({
    done,
    stop(){
      if(!stopping){
        stopping=true;backoffWake?.();
        if(reader){try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* cancellation does not suppress pump completion */}}
      }
      return done;
    }
  });
}
