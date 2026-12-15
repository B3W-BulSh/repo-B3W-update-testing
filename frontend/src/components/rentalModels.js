import small from "../assets/customer/units/STD-S.webp";
import medium from "../assets/customer/units/STD-M.webp";
import large from "../assets/customer/units/STD-L.webp";
import coldSmall from "../assets/customer/units/FRZ-S.webp";
import coldMedium from "../assets/customer/units/FRZ-M.webp";
import coldLarge from "../assets/customer/units/FRZ-L.webp";

export const models = {
  "STD-S": { image: small, scale: .78 },
  "STD-M": { image: medium, scale: .87 },
  "STD-L": { image: large, scale: 1 },
  "FRZ-S": { image: coldSmall, scale: .76 },
  "FRZ-M": { image: coldMedium, scale: .85 },
  "FRZ-L": { image: coldLarge, scale: .96 },
};
