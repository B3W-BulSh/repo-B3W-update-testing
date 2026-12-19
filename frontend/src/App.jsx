import { createBrowserRouter, RouterProvider } from "react-router-dom";
import PortalBoundary from "./components/PortalBoundary";
import AppRoutes from "./routes/AppRoutes";
import { AuthProvider } from "./context/AuthContext";
import { SignalRProvider } from "./context/SignalRContext";
import { LanguageProvider } from "./context/LanguageContext";
import SmoothScroll from "./components/SmoothScroll";
import GlobalShaderBackground from "./components/GlobalShaderBackground";

const router = createBrowserRouter([{
  path: "*",
  element: (
    <PortalBoundary>
      <AuthProvider>
        <SignalRProvider>
          <LanguageProvider>
            <GlobalShaderBackground />
            <SmoothScroll>
              <AppRoutes />
            </SmoothScroll>
          </LanguageProvider>
        </SignalRProvider>
      </AuthProvider>
    </PortalBoundary>
  ),
}]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
