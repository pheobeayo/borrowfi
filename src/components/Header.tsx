import { ConnectButton } from "@rainbow-me/rainbowkit";
import React from "react";

const Header: React.FC = () => {
  return (
    <header className="w-full">
      <div className="py-3 px-4 sm:py-4 sm:px-6 lg:py-6 lg:px-12 flex items-center justify-between bg-gradient-to-r from-blue-900 to-purple-900 text-white shadow-lg">
        {/* Logo and Brand */}
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-shrink-0">
          <div className="w-6 h-6 sm:w-8 sm:h-8 bg-gradient-to-r from-blue-400 to-purple-400 rounded-full flex items-center justify-center">
            <span className="text-sm sm:text-xl font-bold">B</span>
          </div>
          <h1 className="text-lg sm:text-xl lg:text-2xl font-bold truncate">
            BorrowFi
          </h1>
        </div>

        {/* Connect Button */}
        <div className="flex-shrink-0 ml-4">
          <ConnectButton />
        </div>
      </div>
    </header>
  );
};

export default Header;