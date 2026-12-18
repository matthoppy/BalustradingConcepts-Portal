import {it,expect} from "vitest";
import {matches,suggestion,choose} from "../src/http/mail-review";
const j={id:1,number:"V6-12345",customer:"Example Builders",title:"10 Example Rd",status:"accepted"};
it("keeps duplicate sites separate and prioritises job reference",()=>{
 const jobs=[j,{...j,id:2,number:"V6-12346"}];
 expect(matches("10 Example Road",jobs)).toHaveLength(2);
 expect(matches("12345 at 10 Example Road",jobs)).toEqual([j]);
 expect(matches("110 Example Road",jobs)).toEqual([]);
 expect(choose("<script>",jobs)).not.toContain("<script>");
});
it("avoids automatic payment, negative messages and backwards moves",()=>{
 expect(suggestion("glass ordered","accepted")).toBe("in_production");
 expect(suggestion("option 3 accepted","quote_sent")).toBe("accepted");
 expect(suggestion("thank you for installing","in_production")).toBe("installed");
 for(const text of ["balance paid","not installed yesterday","installation complete?","variation pending","damage"]) expect(suggestion(text,"accepted")).toBe("");
 expect(suggestion("glass ordered","paid")).toBe("");
});
