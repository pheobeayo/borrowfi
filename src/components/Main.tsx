import { useAccount, useReadContract, useWriteContract } from "wagmi";
import contracts from "../contracts";
import { formatEther, parseEther, zeroAddress } from "viem";
import { useState, useMemo } from "react";
import React from "react";
import { getParsedError } from "../utils.ts";
import { waitForTransactionReceipt } from "viem/actions";
import { client } from "../config.ts";

interface Notification {
  message: string;
  type: "success" | "error";
}

const Main: React.FC = () => {
  const [cltInput, setCltInput] = useState<string>("");
  const [borrowInput, setBorrowInput] = useState<string>("");
  const [repayInput, setRepayInput] = useState<string>("");
  const [withdrawInput, setWithdrawInput] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [notification, setNotification] = useState<Notification>({ message: "", type: "success" });

  const { address: connectedAccount, isConnected } = useAccount();
  const { writeContractAsync } = useWriteContract();

  // Contract reads
  const { data: totalBorrowed, refetch: refetchTotalBorrowed } = useReadContract({
    ...contracts.borrowFi,
    functionName: "totalBorrowed",
  });

  const { data: totalCollateral, refetch: refetchTotalCollateral } = useReadContract({
    ...contracts.borrowFi,
    functionName: "totalCollateral",
  });

  const { data: userCollateral, refetch: refetchUserCollateral } = useReadContract({
    ...contracts.borrowFi,
    functionName: "collateralOf",
    args: [connectedAccount ?? zeroAddress]
  });

  const { data: userLoan, refetch: refetchUserLoan } = useReadContract({
    ...contracts.borrowFi,
    functionName: "loanOf",
    args: [connectedAccount ?? zeroAddress]
  });

  // Global protocol LTC (not user-specific)
  const { data: protocolLTC, refetch: refetchProtocolLTC } = useReadContract({
    ...contracts.borrowFi,
    functionName: "getLTC",
  });

  // Global protocol health (not user-specific)
  const { data: isProtocolHealthy, refetch: refetchIsProtocolHealthy } = useReadContract({
    ...contracts.borrowFi,
    functionName: "isHealthy",
  });

  const { data: userCLT, refetch: refetchUserCLT } = useReadContract({
    ...contracts.cltToken,
    functionName: "balanceOf",
    args: [connectedAccount ?? zeroAddress]
  });

  const { data: userBFI, refetch: refetchUserBFI } = useReadContract({
    ...contracts.borrowToken,
    functionName: "balanceOf",
    args: [connectedAccount ?? zeroAddress]
  });

  const { data: availableBorrow, refetch: refetchAvailableBorrow } = useReadContract({
    ...contracts.borrowToken,
    functionName: "balanceOf",
    args: [contracts.borrowFi.address]
  });

  const { refetch: refetchAvailableCLT } = useReadContract({
    ...contracts.cltToken,
    functionName: "balanceOf",
    args: [contracts.borrowFi.address]
  });

  const { data: cltAllowance, refetch: refetchCltAllowance } = useReadContract({
    ...contracts.cltToken,
    functionName: "allowance",
    args: [connectedAccount ?? zeroAddress, contracts.borrowFi.address]
  });

  const { data: bfiAllowance, refetch: refetchBfiAllowance } = useReadContract({
    ...contracts.borrowToken,
    functionName: "allowance",
    args: [connectedAccount ?? zeroAddress, contracts.borrowFi.address]
  });

  // Memoized parsed amounts
  const parsedCltAmount = useMemo(() => {
    try {
      return cltInput ? parseEther(cltInput) : BigInt(0);
    } catch {
      return BigInt(0);
    }
  }, [cltInput]);

  const parsedBorrowAmount = useMemo(() => {
    try {
      return borrowInput ? parseEther(borrowInput) : BigInt(0);
    } catch {
      return BigInt(0);
    }
  }, [borrowInput]);

  const parsedRepayAmount = useMemo(() => {
    try {
      return repayInput ? parseEther(repayInput) : BigInt(0);
    } catch {
      return BigInt(0);
    }
  }, [repayInput]);

  const parsedWithdrawAmount = useMemo(() => {
    try {
      return withdrawInput ? parseEther(withdrawInput) : BigInt(0);
    } catch {
      return BigInt(0);
    }
  }, [withdrawInput]);

  // Calculate user-specific LTC
  const calculateUserLTC = (): number => {
    if (!userCollateral || !userLoan || userCollateral === BigInt(0)) return 0;
    return (Number(formatEther(userLoan)) / Number(formatEther(userCollateral))) * 100;
  };

  // Check if user's position is healthy (assuming 80% is the threshold)
  const isUserHealthy = (): boolean => {
    return calculateUserLTC() < 80;
  };

  // Refetch all data
  const refetchAll = async (): Promise<void> => {
    await Promise.all([
      refetchTotalBorrowed(),
      refetchTotalCollateral(),
      refetchUserCollateral(),
      refetchUserLoan(),
      refetchProtocolLTC(),
      refetchIsProtocolHealthy(),
      refetchUserCLT(),
      refetchUserBFI(),
      refetchAvailableBorrow(),
      refetchAvailableCLT(),
      refetchCltAllowance(),
      refetchBfiAllowance()
    ]);
  };

  // Show notification
  const showNotification = (message: string, type: "success" | "error" = "success"): void => {
    setNotification({ message, type });
    setTimeout(() => setNotification({ message: "", type: "success" }), 5000);
  };

  // Check if CLT allowance is sufficient
  const hasCLTAllowance = useMemo(() => {
    return Boolean(cltAllowance && cltAllowance >= parsedCltAmount);
  }, [cltAllowance, parsedCltAmount]);

  // Check if BFI allowance is sufficient
  const hasBFIAllowance = useMemo(() => {
    return Boolean(bfiAllowance && bfiAllowance >= parsedRepayAmount);
  }, [bfiAllowance, parsedRepayAmount]);

  // Add Collateral Function
  const addCollateral = async (): Promise<void> => {
    if (!cltInput || parseFloat(cltInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      if (userCLT && userCLT < parsedCltAmount) {
        throw new Error("Insufficient CLT balance");
      }

      const txHash = await writeContractAsync({
        ...contracts.borrowFi,
        functionName: "addCollateral",
        args: [parsedCltAmount]
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("Collateral added successfully!");
          setCltInput("");
          await refetchAll();
        } else {
          throw new Error("Transaction failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Transaction failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Approve CLT Function
  const approveCLT = async (): Promise<void> => {
    if (!cltInput || parseFloat(cltInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      const txHash = await writeContractAsync({
        ...contracts.cltToken,
        functionName: "approve",
        args: [contracts.borrowFi.address, parsedCltAmount],
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("CLT approved successfully!");
          await refetchAll();
        } else {
          throw new Error("Approval failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Approval failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Borrow Function
  const borrowFunds = async (): Promise<void> => {
    if (!borrowInput || parseFloat(borrowInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      if (availableBorrow && availableBorrow < parsedBorrowAmount) {
        throw new Error("Insufficient funds available to borrow");
      }

      const txHash = await writeContractAsync({
        ...contracts.borrowFi,
        functionName: "borrow",
        args: [parsedBorrowAmount]
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("Borrowed successfully!");
          setBorrowInput("");
          await refetchAll();
        } else {
          throw new Error("Borrow failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Borrow failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Repay Function
  const repayLoan = async (): Promise<void> => {
    if (!repayInput || parseFloat(repayInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      if (userBFI && userBFI < parsedRepayAmount) {
        throw new Error("Insufficient BFI balance");
      }

      const txHash = await writeContractAsync({
        ...contracts.borrowFi,
        functionName: "repay",
        args: [parsedRepayAmount]
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("Loan repaid successfully!");
          setRepayInput("");
          await refetchAll();
        } else {
          throw new Error("Repayment failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Repayment failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Approve BFI Function
  const approveBFI = async (): Promise<void> => {
    if (!repayInput || parseFloat(repayInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      const txHash = await writeContractAsync({
        ...contracts.borrowToken,
        functionName: "approve",
        args: [contracts.borrowFi.address, parsedRepayAmount],
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("BFI approved successfully!");
          await refetchAll();
        } else {
          throw new Error("Approval failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Approval failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Withdraw Collateral Function
  const withdrawCollateral = async (): Promise<void> => {
    if (!withdrawInput || parseFloat(withdrawInput) <= 0) {
      showNotification("Please enter a valid amount", "error");
      return;
    }

    setIsLoading(true);
    try {
      if (userCollateral && userCollateral < parsedWithdrawAmount) {
        throw new Error("Insufficient collateral to withdraw");
      }

      const txHash = await writeContractAsync({
        ...contracts.borrowFi,
        functionName: "withdrawCollateral",
        args: [parsedWithdrawAmount]
      });

      if (txHash) {
        const receipt = await waitForTransactionReceipt(client, { hash: txHash });
        if (receipt) {
          showNotification("Collateral withdrawn successfully!");
          setWithdrawInput("");
          await refetchAll();
        } else {
          throw new Error("Withdrawal failed");
        }
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(error);
      const errorMessage = getParsedError ? getParsedError(error) : error.message || "Withdrawal failed";
      showNotification(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => (e: React.ChangeEvent<HTMLInputElement>): void => {
    const value = e.target.value;
    // Allow empty string, numbers, and decimal points
    if (value === '' || /^\d*\.?\d*$/.test(value)) {
      setter(value);
    }
  };

  // Error checking functions
  const getCltError = (): string => {
    if (parsedCltAmount === BigInt(0)) return "";
    if (parsedCltAmount > (userCLT ?? BigInt(0))) return "Insufficient CLT Balance";
    return "";
  };

  const getBorrowError = (): string => {
    if (parsedBorrowAmount === BigInt(0)) return "";
    if (parsedBorrowAmount > (availableBorrow ?? BigInt(0))) return "Insufficient funds available";
    return "";
  };

  const getRepayError = (): string => {
    if (parsedRepayAmount === BigInt(0)) return "";
    if (parsedRepayAmount > (userBFI ?? BigInt(0))) return "Insufficient BFI Balance";
    if (parsedRepayAmount > (userLoan ?? BigInt(0))) return "Amount exceeds loan";
    return "";
  };

  const getWithdrawError = (): string => {
    if (parsedWithdrawAmount === BigInt(0)) return "";
    if (parsedWithdrawAmount > (userCollateral ?? BigInt(0))) return "Insufficient collateral";
    return "";
  };

  if (!isConnected) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="text-center p-8 bg-white rounded-lg shadow-lg">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Welcome to BorrowFi</h2>
          <p className="text-gray-600 mb-6">Please connect your wallet to continue</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white p-8">
      {/* Notification */}
      {notification.message && (
        <div className={`fixed top-4 right-4 p-4 rounded-lg shadow-lg z-50 transition-all duration-300 ${
          notification.type === "error" ? "bg-red-500 text-white" : "bg-green-500 text-white"
        }`}>
          {notification.message}
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Protocol Stats */}
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">Protocol Overview</h2>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <p className="text-sm text-gray-600">Total Borrowed</p>
              <p className="text-2xl font-bold text-blue-600">
                {formatEther(totalBorrowed ?? BigInt(0))} BFI
              </p>
            </div>
            <div className="text-center p-4 bg-green-50 rounded-lg">
              <p className="text-sm text-gray-600">Total Collateral</p>
              <p className="text-sm font-normal text-green-600">
                {formatEther(totalCollateral ?? BigInt(0))} CLT
              </p>
            </div>
            <div className="text-center p-4 bg-purple-50 rounded-lg">
              <p className="text-sm text-gray-600">Available to Borrow</p>
              <p className="text-2xl font-bold text-purple-600">
                {formatEther(availableBorrow ?? BigInt(0))} BFI
              </p>
            </div>
            <div className="text-center p-4 bg-yellow-50 rounded-lg">
              <p className="text-sm text-gray-600">Protocol LTC</p>
              <p className="text-2xl font-bold text-yellow-600">
                {Number(protocolLTC ?? 0)}%
              </p>
            </div>
            <div className="text-center p-4 bg-orange-50 rounded-lg">
              <p className="text-sm text-gray-600">Protocol Health</p>
              <p className={`text-2xl font-bold ${isProtocolHealthy ? "text-green-600" : "text-red-600"}`}>
                {isProtocolHealthy ? "Healthy" : "Unhealthy"}
              </p>
            </div>
          </div>
        </div>

        {/* User Stats */}
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">Your Position</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6">
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">Your Collateral</p>
              <p className="text-xl font-bold text-gray-800">
                {formatEther(userCollateral ?? BigInt(0))} CLT
              </p>
            </div>
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">Your Loan</p>
              <p className="text-xl font-bold text-gray-800">
                {formatEther(userLoan ?? BigInt(0))} BFI
              </p>
            </div>
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">CLT Balance</p>
              <p className="text-xl font-bold text-gray-800">
                {formatEther(userCLT ?? BigInt(0))} CLT
              </p>
            </div>
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">BFI Balance</p>
              <p className="text-xl font-bold text-gray-800">
                {formatEther(userBFI ?? BigInt(0))} BFI
              </p>
            </div>
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">Your LTC</p>
              <p className="text-xl font-bold text-gray-800">
                {calculateUserLTC().toFixed(2)}%
              </p>
            </div>
            <div className="text-center p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">Position Health</p>
              <p className={`text-xl font-bold ${isUserHealthy() ? "text-green-600" : "text-red-600"}`}>
                {isUserHealthy() ? "Healthy" : "At Risk"}
              </p>
            </div>
          </div>
        </div>

        {/* Actions Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Add Collateral */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h3 className="text-xl font-bold text-gray-800 mb-4">Add Collateral</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="clt-input" className="block text-sm font-medium text-gray-700 mb-2">
                  Amount (CLT)
                </label>
                <input
                  id="clt-input"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  type="text"
                  inputMode="decimal"
                  value={cltInput}
                  onChange={handleInputChange(setCltInput)}
                  placeholder="Enter amount"
                  disabled={isLoading}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Available: {formatEther(userCLT ?? BigInt(0))} CLT
                </p>
                {getCltError() && (
                  <p className="text-xs text-red-500 mt-1">{getCltError()}</p>
                )}
              </div>
              <button
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors"
                onClick={hasCLTAllowance ? addCollateral : approveCLT}
                disabled={isLoading || (parsedCltAmount === BigInt(0)) || !!getCltError()}
              >
                {isLoading ? "Processing..." : hasCLTAllowance ? "Add Collateral" : "Approve CLT"}
              </button>
            </div>
          </div>

          {/* Withdraw Collateral */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h3 className="text-xl font-bold text-gray-800 mb-4">Withdraw Collateral</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="withdraw-input" className="block text-sm font-medium text-gray-700 mb-2">
                  Amount (CLT)
                </label>
                <input
                  id="withdraw-input"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent outline-none"
                  type="text"
                  inputMode="decimal"
                  value={withdrawInput}
                  onChange={handleInputChange(setWithdrawInput)}
                  placeholder="Enter amount"
                  disabled={isLoading}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Deposited: {formatEther(userCollateral ?? BigInt(0))} CLT
                </p>
                {getWithdrawError() && (
                  <p className="text-xs text-red-500 mt-1">{getWithdrawError()}</p>
                )}
              </div>
              <button
                className="w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors"
                onClick={withdrawCollateral}
                disabled={isLoading || (parsedWithdrawAmount === BigInt(0)) || !!getWithdrawError()}
              >
                {isLoading ? "Processing..." : "Withdraw Collateral"}
              </button>
            </div>
          </div>

          {/* Borrow */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h3 className="text-xl font-bold text-gray-800 mb-4">Borrow</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="borrow-input" className="block text-sm font-medium text-gray-700 mb-2">
                  Amount (BFI)
                </label>
                <input
                  id="borrow-input"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent outline-none"
                  type="text"
                  inputMode="decimal"
                  value={borrowInput}
                  onChange={handleInputChange(setBorrowInput)}
                  placeholder="Enter amount"
                  disabled={isLoading}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Available: {formatEther(availableBorrow ?? BigInt(0))} BFI
                </p>
                {getBorrowError() && (
                  <p className="text-xs text-red-500 mt-1">{getBorrowError()}</p>
                )}
              </div>
              <button
                className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors"
                onClick={borrowFunds}
                disabled={isLoading || (parsedBorrowAmount === BigInt(0)) || !!getBorrowError()}
              >
                {isLoading ? "Processing..." : "Borrow"}
              </button>
            </div>
          </div>

          {/* Repay */}
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h3 className="text-xl font-bold text-gray-800 mb-4">Repay Loan</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="repay-input" className="block text-sm font-medium text-gray-700 mb-2">
                  Amount (BFI)
                </label>
                <input
                  id="repay-input"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent outline-none"
                  type="text"
                  inputMode="decimal"
                  value={repayInput}
                  onChange={handleInputChange(setRepayInput)}
                  placeholder="Enter amount"
                  disabled={isLoading}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Outstanding: {formatEther(userLoan ?? BigInt(0))} BFI | Balance: {formatEther(userBFI ?? BigInt(0))} BFI
                </p>
                {getRepayError() && (
                  <p className="text-xs text-red-500 mt-1">{getRepayError()}</p>
                )}
              </div>
              <button
                className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 text-white font-medium py-3 rounded-lg transition-colors"
                onClick={hasBFIAllowance ? repayLoan : approveBFI}
                disabled={isLoading || (parsedRepayAmount === BigInt(0)) || !!getRepayError()}
              >
                {isLoading ? "Processing..." : hasBFIAllowance ? "Repay" : "Approve BFI"}
              </button>
            </div>
          </div>
        </div>

        {/* Debug Section */}
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4">Debug Info</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="font-medium">CLT Allowance:</p>
              <p className="text-gray-600">{formatEther(cltAllowance ?? BigInt(0))}</p>
            </div>
            <div>
              <p className="font-medium">BFI Allowance:</p>
              <p className="text-gray-600">{formatEther(bfiAllowance ?? BigInt(0))}</p>
            </div>
            <div>
              <p className="font-medium">Has CLT Allowance:</p>
              <p className="text-gray-600">{hasCLTAllowance ? "Yes" : "No"}</p>
            </div>
            <div>
              <p className="font-medium">Has BFI Allowance:</p>
              <p className="text-gray-600">{hasBFIAllowance ? "Yes" : "No"}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Main;