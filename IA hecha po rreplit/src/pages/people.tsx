import { useListPeople, useDeletePerson } from "@workspace/api-client-react";
import { User, Trash2, Search, Users as UsersIcon } from "lucide-react";
import { useState } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";

export function People() {
  const { data: people, isLoading } = useListPeople({ query: { queryKey: ['/api/people'] } });
  const [search, setSearch] = useState("");
  const queryClient = useQueryClient();
  
  const deletePerson = useDeletePerson({
     mutation: {
        onSuccess: () => {
           queryClient.invalidateQueries({ queryKey: ['/api/people'] });
           queryClient.invalidateQueries({ queryKey: ['/api/people/stats'] });
        }
     }
  });

  const filteredPeople = people?.filter(p => 
    p.name.toLowerCase().includes(search.toLowerCase()) || 
    p.role?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex-1 flex flex-col p-6 max-w-6xl mx-auto w-full h-full">
      <div className="flex items-center justify-between mb-8">
        <h2 className="text-2xl font-mono uppercase tracking-widest text-foreground flex items-center gap-3">
          <UsersIcon className="w-6 h-6 text-primary" /> Directory
        </h2>
        
        <div className="relative w-72">
           <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
           <input 
              type="text" 
              placeholder="SEARCH IDENTITIES..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-background border border-border rounded-md pl-9 pr-4 py-2 font-mono text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
           />
        </div>
      </div>

      <div className="flex-1 overflow-auto pr-2 pb-4">
         {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
               {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="h-40 bg-card border border-border rounded-lg animate-pulse" />
               ))}
            </div>
         ) : filteredPeople?.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-4 text-muted-foreground border border-dashed border-border rounded-lg bg-card/50">
               <User className="w-12 h-12 opacity-20" />
               <p className="font-mono uppercase text-sm">No identities found in database.</p>
               <Link href="/register" className="text-primary font-mono text-sm underline underline-offset-4 mt-2">REGISTER NEW</Link>
            </div>
         ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
               {filteredPeople?.map((person, i) => (
                  <div 
                     key={person.id} 
                     className="bg-card border border-border rounded-lg p-4 flex gap-4 hover:border-primary/50 transition-colors group animate-in fade-in slide-in-from-bottom-4"
                     style={{ animationFillMode: 'both', animationDelay: `${i * 50}ms` }}
                  >
                     <div className="w-20 h-20 shrink-0 rounded bg-background border border-border overflow-hidden">
                        {person.photoUrl ? (
                           <img src={person.photoUrl} alt={person.name} className="w-full h-full object-cover grayscale contrast-125" />
                        ) : (
                           <div className="w-full h-full flex items-center justify-center bg-primary/5 text-primary text-xl font-mono">
                              {person.name.charAt(0)}
                           </div>
                        )}
                     </div>
                     
                     <div className="flex-1 min-w-0 flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                           <h3 className="font-mono font-bold text-foreground truncate">{person.name}</h3>
                           <button 
                              onClick={() => {
                                 if (window.confirm(`Delete record for ${person.name}?`)) {
                                    deletePerson.mutate({ id: person.id });
                                 }
                              }}
                              className="text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                              title="Delete Record"
                           >
                              <Trash2 className="w-4 h-4" />
                           </button>
                        </div>
                        
                        {person.role && (
                           <span className="text-xs font-mono text-primary truncate block mt-1">{person.role}</span>
                        )}
                        
                        <div className="mt-auto pt-2 text-[10px] font-mono text-muted-foreground flex justify-between border-t border-border/50">
                           <span>ID: #{person.id.toString().padStart(4, '0')}</span>
                           <span>{format(new Date(person.createdAt), 'MMM dd, yyyy')}</span>
                        </div>
                     </div>
                  </div>
               ))}
            </div>
         )}
      </div>
    </div>
  );
}
