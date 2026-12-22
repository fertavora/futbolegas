import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

const REGLAS = [
  { valor: '1', label: 'Asistir', variant: 'outline' as const },
  { valor: '+1', label: 'Empate', variant: 'secondary' as const },
  { valor: '+2', label: 'Ganar por menos de 3 goles', variant: 'secondary' as const },
  { valor: '+3', label: 'Ganar por 3 o 4 goles', variant: 'default' as const },
  { valor: '+4', label: 'Ganar por más de 5 goles', variant: 'default' as const },
  { valor: '-1', label: 'Por abandonar cabreado', variant: 'destructive' as const },
];

export default function App() {

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto p-4">
      <h1 className="text-center font-poppins text-xl font-bold text-foreground">Reglas</h1>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-bold text-foreground">Puntajes</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableBody>
              {REGLAS.map((regla) => (
                <TableRow key={regla.label}>
                  <TableCell className="w-16 py-2">
                    <Badge variant={regla.variant} className="scoreboard-num w-full justify-center">
                      {regla.valor}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-2 text-foreground">{regla.label}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </main>
  );
}
