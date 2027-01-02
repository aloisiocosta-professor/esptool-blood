// Generic ESPError public host contract; no device operations.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ESPError } from "../web/error.mjs";

const inputs = [undefined, "", "ordinary", "Unicode: á 😀", "line\nbreak", "zero\0byte"];
const observations = (Constructor, message) => {
    const err = new Constructor(message);
    return {name:err.name, message:err.message, rendered:String(err),
        ownMessage:Object.hasOwn(err,"message"), ownName:Object.hasOwn(err,"name"),
        instanceOfError:err instanceof Error, instanceOfPublic:err instanceof Constructor,
        prototype:Object.getPrototypeOf(err)===Constructor.prototype,
        constructor:err.constructor===Constructor, hasStack:typeof err.stack==="string"};
};
test("ESPError constructor and prototype match recorded baseline", () => {
    for (const msg of inputs) {
        assert.deepEqual(observations(ESPError,msg), {name:"ESPError",message:msg??"",
            rendered:msg ? "ESPError: "+msg : "ESPError",
            ownMessage:msg!==undefined,ownName:true,instanceOfError:true,instanceOfPublic:true,
            prototype:true,constructor:true,hasStack:true});
    }
});
test("derived generic Error class keeps its name and prototype", () => {
    class SyntheticError extends ESPError {}
    const err=new SyntheticError("test");
    assert.equal(err.name,"SyntheticError");
    assert.equal(err.message,"test");
    assert.equal(String(err),"SyntheticError: test");
    assert.ok(err instanceof Error && err instanceof ESPError && err instanceof SyntheticError);
    assert.equal(Object.getPrototypeOf(err),SyntheticError.prototype);
});
