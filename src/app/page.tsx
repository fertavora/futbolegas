import HomeMain from "@/components/HomeMain";
import ResumenEscritorio from "@/components/ResumenEscritorio";

export default function App() {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        <HomeMain />
      </div>
      <ResumenEscritorio />
    </>
  );
}
