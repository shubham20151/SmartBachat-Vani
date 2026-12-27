import Dash from "@/components/home";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { featuresData, howItWorksData, statsData } from "@/data/landing";
import Link from "next/link";

export default function Home() {
  return (
    <div className="mt-28">
      <Dash />

      {/* Product Capabilities Strip */}
      <section className="py-12 bg-slate-50 border-y border-slate-200/70">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {statsData.map((stat, index) => (
              <div key={index} className="text-center">
                <div className="text-3xl sm:text-4xl font-bold text-blue-600 mb-1">
                  {stat.value}
                </div>
                <div className="text-sm text-gray-600 font-medium">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20">
        <div className="container mx-auto px-4">
          <h2 className="text-3xl sm:text-5xl font-bold text-center mb-4">
            Everything you need to save smarter
          </h2>
          <p className="text-center text-gray-600 max-w-2xl mx-auto mb-12">
            Powered by Sarvam Document AI, Saaras v4, Sarvam-105B, Bulbul v3,
            Mayura v1, and Sarvam Prism for an Indic-first savings workflow.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuresData.map((feature, index) => (
              <Card
                key={index}
                className="p-6 border-slate-200/80 transition hover:shadow-md hover:border-blue-200"
              >
                <CardContent className="space-y-4 pt-2">
                  {feature.icon}
                  <h3 className="text-xl font-semibold">{feature.title}</h3>
                  <p className="text-gray-600 leading-relaxed">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 bg-blue-50">
        <div className="container mx-auto px-4">
          <h2 className="text-3xl sm:text-5xl font-bold text-center mb-14">
            How it Works
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {howItWorksData.map((step, index) => (
              <div className="text-center" key={index}>
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-6">
                  {step.icon}
                </div>
                <h3 className="text-xl font-semibold mb-3">{step.title}</h3>
                <p className="text-gray-600 max-w-sm mx-auto">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-20 bg-blue-600">
        <div className="container mx-auto px-4 text-white text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
            Ready to save more in your language?
          </h2>
          <p className="text-blue-100 mb-8 max-w-2xl mx-auto">
            Scan receipts, log expenses by Indic voice, spot non-essential
            leaks, and hear actionable savings tips with SmartBachat Vani.
          </p>
          <Link href="/dashboard">
            <Button
              size="lg"
              className="cursor-pointer bg-white text-blue-600 hover:bg-blue-50 font-semibold px-8"
            >
              Launch Dashboard
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
