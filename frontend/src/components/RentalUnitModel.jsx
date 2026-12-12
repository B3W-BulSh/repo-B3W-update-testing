import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import small from "../assets/customer/units/STD-S.webp";
import medium from "../assets/customer/units/STD-M.webp";
import large from "../assets/customer/units/STD-L.webp";
import coldSmall from "../assets/customer/units/FRZ-S.webp";
import coldMedium from "../assets/customer/units/FRZ-M.webp";
import coldLarge from "../assets/customer/units/FRZ-L.webp";

const models = {
  "STD-S": { image: small, scale: .78 },
  "STD-M": { image: medium, scale: .87 },
  "STD-L": { image: large, scale: 1 },
  "FRZ-S": { image: coldSmall, scale: .76 },
  "FRZ-M": { image: coldMedium, scale: .85 },
  "FRZ-L": { image: coldLarge, scale: .96 },
};

export default function RentalUnitModel({ unit, code }) {
  const reduced = useReducedMotion();
  const { image, scale } = models[code];
  return (
    <div className="rental-model-enter" aria-hidden="true">
      {code.startsWith("FRZ-") && !reduced && <span key={unit.id} className="rental-frost" />}
      <AnimatePresence initial={false} mode="wait">
        <motion.svg key={unit.id} className="rental-model-scene" viewBox="0 0 1448 1086"
          initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
          transition={{ duration: reduced ? 0 : .18, ease: "easeOut" }}>
          <g transform={`translate(724 620) scale(${scale}) translate(-724 -620)`}>
            <image href={image} width="1448" height="1086" />
          </g>
        </motion.svg>
      </AnimatePresence>
    </div>
  );
}
