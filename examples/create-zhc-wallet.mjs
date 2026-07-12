import { generateBip39ZhcWallet } from "../dist/index.js";

const wallet = generateBip39ZhcWallet(12);

console.log({
  address: wallet.address,
  derivationPath: wallet.derivationPath,
  words: wallet.words.length,
});
