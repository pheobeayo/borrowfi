import { erc20Abi, type Abi, type Address } from "viem";
import borrowFiAbi from "./abis/borrowFi";

type TContracts = Record<
  string,
  {
    address: Address;
    abi: Abi;
  }
>;

const contracts = {
  borrowFi: {
    address: "0x306b3300A32C023d13D0846DD6Ffb4f5dfa89643",
    abi: borrowFiAbi,
  },
  cltToken: {
    address: "0x40F01b39E488e30E7Fa67522E5B2622F42DF44B0",
    abi: erc20Abi,
  },
  borrowToken: {
    address: "0x40F01b39E488e30E7Fa67522E5B2622F42DF44B0",
    abi: erc20Abi,
  },
} as const satisfies TContracts;

export default contracts;