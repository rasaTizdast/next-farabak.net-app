import { io } from "next/cache";
import Image from "next/image";
import { Suspense } from "react";

import Link from "@/components/NoPrefetchLink";
import { PublicShell } from "@/components/public/PublicShell";
import { fetchMenuCategories } from "@/helpers/menuHelpers";

import UserStatusIcon from "./UserStatusIcon";
import HamburgerMenu from "../hambugerMenu/HamburgerMenu";
import NavBar from "../navbar/Navbar";
import SearchBox from "../searchBox/SearchBox";

async function HeaderMobileMenu() {
  // Keep the request-time retry inside this slot so the rest of the header renders immediately.
  await io();
  const categories = await fetchMenuCategories();

  return <HamburgerMenu categories={categories} />;
}

function HeaderMobileMenuFallback() {
  return (
    <div aria-hidden="true" className="relative hidden size-[34px] shrink-0 max-lg:block">
      <span className="absolute top-[9px] left-[4px] h-[2px] w-[26px] rounded-full bg-white" />
      <span className="absolute top-1/2 left-[4px] h-[2px] w-[26px] -translate-y-1/2 rounded-full bg-white" />
      <span className="absolute bottom-[9px] left-[4px] h-[2px] w-[26px] rounded-full bg-white" />
    </div>
  );
}

const Header = () => {
  return (
    <header className="sticky top-0 z-6 min-h-20 w-full bg-(--farabak-mega-menu-bg) py-4 transition-shadow duration-300 hover:shadow-[0_4px_10px_rgba(0,0,0,0.1)]">
      <PublicShell className="flex min-h-12 items-center justify-between gap-3 transition-colors duration-300">
        <Suspense fallback={<HeaderMobileMenuFallback />}>
          <HeaderMobileMenu />
        </Suspense>
        <Link
          href="/"
          aria-label="صفحه اصلی فرابک"
          className="inline-flex aspect-15/4 w-[clamp(140px,45vw,180px)] shrink-0 rounded-sm focus-visible:ring-2 focus-visible:ring-(--farabak-action-blue) focus-visible:ring-offset-2 focus-visible:ring-offset-(--farabak-mega-menu-bg) focus-visible:outline-none"
        >
          <Image
            className="size-full cursor-pointer object-contain"
            src="/Farabak_Logo.webp"
            alt="Farabak logo"
            width={180}
            height={48}
            loading="eager"
            sizes="(max-width: 400px) 45vw, 180px"
          />
        </Link>
        <NavBar />
        <UserStatusIcon />
        <SearchBox />
      </PublicShell>
    </header>
  );
};

export default Header;
