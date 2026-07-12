import eccDefault, * as eccNamespace from "@bitcoinerlab/secp256k1";

const base =
  (eccDefault ||
    (eccNamespace as unknown as { default?: typeof eccNamespace }).default ||
    eccNamespace) as typeof eccNamespace;

export const secp256k1 = {
  isPoint: base.isPoint.bind(base),
  isPointCompressed: base.isPointCompressed.bind(base),
  isPrivate: base.isPrivate.bind(base),
  isXOnlyPoint: base.isXOnlyPoint.bind(base),
  pointAdd: base.pointAdd.bind(base),
  pointAddScalar: base.pointAddScalar.bind(base),
  pointCompress: base.pointCompress.bind(base),
  pointFromScalar: base.pointFromScalar.bind(base),
  pointMultiply: base.pointMultiply.bind(base),
  privateAdd: base.privateAdd.bind(base),
  privateNegate: base.privateNegate.bind(base),
  privateSub: base.privateSub.bind(base),
  recover: base.recover.bind(base),
  sign: base.sign.bind(base),
  signRecoverable: base.signRecoverable.bind(base),
  signSchnorr: base.signSchnorr.bind(base),
  verify: base.verify.bind(base),
  verifySchnorr: base.verifySchnorr.bind(base),
  xOnlyPointAddTweak: base.xOnlyPointAddTweak.bind(base),
  xOnlyPointFromPoint: base.xOnlyPointFromPoint.bind(base),
  xOnlyPointFromScalar: base.xOnlyPointFromScalar.bind(base),
};
