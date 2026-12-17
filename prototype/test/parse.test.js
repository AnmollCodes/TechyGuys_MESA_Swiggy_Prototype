/* Parser regression suite.

   The fixtures are synthetic and sanitised, while retaining representative
   JSON, markdown, and prose response shapes. They keep parser behaviour
   reproducible without publishing account-derived addresses or catalogue IDs. */
var fs = require("fs"), path = require("path");
var P = require("../js/parse-swiggy.js");
var DIR = path.join(__dirname, "fixtures");
var read = function (f) { return fs.readFileSync(path.join(DIR, f), "utf8"); };
var json = function (f) { return JSON.parse(read(f)); };

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra ? "  >> " + extra : "")); }
}

console.log("\n-- best(): finds the data block, not the guidance block --");
var imResult = { content: json("instamart_search.json") };
var payload = P.best(imResult);
ok("walks past the guidance block to the JSON", !!(payload && payload.products));
ok("plain JSON payload passes through", P.best({ payload: { a: 1 } }).a === 1);
ok("prose result returns its text", typeof P.best({ content: [{ type: "text", text: "hello" }] }) === "string");
ok("null result is safe", P.best(null) === "");

console.log("\n-- food search: JSON --");
var rs = P.foodRestaurants(json("food_search.json"));
ok("one restaurant parsed", rs.length === 1);
ok("the (Ad) suffix is stripped", rs[0].name === "Campus Kitchen", rs[0].name);
ok("cost for two becomes a number", rs[0].costForTwo === 400, String(rs[0].costForTwo));
ok("open state read", rs[0].open === true);

console.log("\n-- dineout: prose --");
var vs = P.dineoutVenues(read("dineout_search.txt"));
ok("three venues parsed", vs.length === 3, String(vs.length));
ok("rating is numeric", vs[0].rating === 4.5);
ok("cost parsed past the comma", vs[1].costForTwo === 1400, String(vs[1].costForTwo));
ok("id captured", vs[2].id === "9000003");
ok("header and footer lines ignored", vs.every(function (v) { return v.name.length < 40; }));

console.log("\n-- scenes: prose --");
var ev = P.scenesEvents(read("scenes_discover.txt"));
ok("three events parsed", ev.length === 3, String(ev.length));
ok("price read from the tail", ev[1].price === 125, String(ev[1].price));
ok("expensive event also read", ev[2].price === 2772);
ok("eventId captured", ev[0].id === "900000101");
ok("date captured", /Dec/.test(ev[0].when), ev[0].when);

console.log("\n-- addresses: prose, ids only --");
var ad = P.addresses(read("addresses.txt"));
ok("two addresses parsed", ad.addresses.length === 2);
ok("labels captured", ad.addresses[1].label === "home", ad.addresses[1].label);
ok("suggested id preferred", ad.defaultAddressId === "sample-campus__001");
ok("no street is retained", JSON.stringify(ad).indexOf("Sample Road") === -1);

console.log("\n-- restaurant menu: markdown --");
var menu = P.restaurantMenu(read("food_menu.md"));
ok("two sections parsed", menu.length === 2, String(menu.length));
ok("prices are numbers", menu[0].items[0].price === 129);
ok("veg flag read", menu[0].items[0].veg === true);
ok("non-veg not read as veg", menu[1].items[0].veg === false);
ok("bestseller read", menu[0].items[0].bestseller === true);
ok("header lines are not items", menu[0].title === "Recommended", menu[0].title);

console.log("\n-- instamart: JSON, variations and offerPrice --");
var items = P.instamartProducts(payload);
ok("three products parsed", items.length === 3, String(items.length));
ok("offer price preferred over mrp", items[0].price === 156, String(items[0].price));
ok("mrp retained when it differs", items[0].mrp === 180);
ok("pack size read", /420 g/.test(items[0].pack), items[0].pack);
ok("sku captured for cart calls", !!items[0].skuId);

console.log("\n-- fail closed --");
ok("junk yields nothing, not garbage", P.dineoutVenues("1. nonsense").length === 0);
ok("empty input is safe", P.scenesEvents("").length === 0 && P.restaurantMenu("").length === 0);
ok("null input is safe", P.addresses(null).addresses.length === 0);
ok("missing price row is skipped",
   P.instamartProducts({ products: [{ displayName: "x", variations: [{ price: {} }] }] }).length === 0);

console.log("\n" + pass + " passed, " + fail + " failed\n");
process.exit(fail ? 1 : 0);
