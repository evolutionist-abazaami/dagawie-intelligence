import { useState } from "react";
import { AlertTriangle, GitCompare } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import LocationSearch from "./LocationSearch";

const eventTypes = [
  { value: "deforestation", label: "Deforestation" },
  { value: "vegetation_loss", label: "Vegetation Loss" },
  { value: "flood", label: "Flood" },
  { value: "drought", label: "Drought" },
  { value: "urbanization", label: "Urbanization" },
  { value: "wildfire", label: "Wildfire" },
];

const ComparisonMode = () => {
  const [eventType, setEventType] = useState("deforestation");
  const [selectedLocation, setSelectedLocation] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [period1Start, setPeriod1Start] = useState("2020-01-01");
  const [period1End, setPeriod1End] = useState("2021-01-01");
  const [period2Start, setPeriod2Start] = useState("2023-01-01");
  const [period2End, setPeriod2End] = useState("2024-01-01");

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <GitCompare className="h-5 w-5 text-primary" />
        <h3 className="text-lg font-bold">Comparison Mode</h3>
      </div>

      <Card className="p-3 border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="text-xs text-muted-foreground">
            Historical satellite scenes and validated change measurements are not connected. Periods selected below
            will not be analyzed or rendered as before-and-after imagery.
          </p>
        </div>
      </Card>

      <div>
        <label className="mb-2 block text-sm font-medium">Event Type</label>
        <Select value={eventType} onValueChange={setEventType}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {eventTypes.map((type) => (
              <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium">Location</label>
        <LocationSearch
          onLocationSelect={setSelectedLocation}
          placeholder="Search location..."
          defaultValue={selectedLocation?.name}
        />
      </div>

      <Card className="space-y-2 bg-muted/30 p-4">
        <p className="text-sm font-medium text-primary">Period 1</p>
        <div className="grid grid-cols-2 gap-2">
          <Input aria-label="Period 1 start date" type="date" value={period1Start} onChange={(event) => setPeriod1Start(event.target.value)} />
          <Input aria-label="Period 1 end date" type="date" value={period1End} onChange={(event) => setPeriod1End(event.target.value)} />
        </div>
      </Card>

      <Card className="space-y-2 bg-muted/30 p-4">
        <p className="text-sm font-medium text-secondary">Period 2</p>
        <div className="grid grid-cols-2 gap-2">
          <Input aria-label="Period 2 start date" type="date" value={period2Start} onChange={(event) => setPeriod2Start(event.target.value)} />
          <Input aria-label="Period 2 end date" type="date" value={period2End} onChange={(event) => setPeriod2End(event.target.value)} />
        </div>
      </Card>

      <Button className="w-full" disabled>
        <GitCompare className="mr-2 h-4 w-4" />
        Comparison Unavailable
      </Button>
    </div>
  );
};

export default ComparisonMode;
