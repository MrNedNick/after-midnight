"""Extract one Prague night from the December 22 ROPID GTFS snapshot."""
from zipfile import ZipFile
from collections import defaultdict
from datetime import datetime, timedelta
import csv, io, json, sys

z=ZipFile(sys.argv[1])
def rows(name):
 return csv.DictReader(io.TextIOWrapper(z.open(name+'.txt'),encoding='utf-8-sig'))
def datekey(dt):return dt.strftime('%Y%m%d')
def services(dt):
 d=datekey(dt)
 a={r['service_id'] for r in rows('calendar') if r['start_date']<=d<=r['end_date'] and r[dt.strftime('%A').lower()]=='1'}
 for r in rows('calendar_dates'):
  if r['date']==d:
   if r['exception_type']=='1':a.add(r['service_id'])
   else:a.discard(r['service_id'])
 return a

def seconds(s):
 h,m,sec=map(int,s.split(':'))
 return h*3600+m*60+sec

def xy(lon,lat):
 return round((float(lon)-14.4200)*71445),round((50.0793-float(lat))*111230)

night=datetime(2026,12,23)
calendar={day:services(night+timedelta(days=day)) for day in [-1,0]}
routes={r['route_id']:r for r in rows('routes') if r['route_type'] in ('0','1')}
trips={r['trip_id']:r for r in rows('trips') if r['route_id'] in routes}
calls=defaultdict(list)
for s in z.open('stop_times.txt'):
 if s.split(b',',1)[0].decode() not in trips:continue
 tid,ar,dp,stop,seq,_,pu,do,dist,*_=next(csv.reader([s.decode()]))
 calls[tid].append([seconds(ar),seconds(dp),stop,round(float(dist)*1000),int(pu or 0),int(do or 0)])

rides,patterns,stops,shapes=[],{},{},defaultdict(list)
used=set()
points={r['stop_id']:[r['stop_name'],*xy(r['stop_lon'],r['stop_lat']),r['platform_code']] for r in rows('stops')}
for day,active in calendar.items():
 shift=day*86400
 for tid,v in calls.items():
  trip=trips[tid]
  if trip['service_id'] not in active or v[-1][0]+shift < -1800 or v[0][1]+shift > 21600:continue
  route=routes[trip['route_id']]
  line=route['route_short_name']
  kind='metro' if route['route_type']=='1' else 'night' if route['is_night']=='1' else 'day'
  shape=trip['shape_id']
  used.add(shape)
  pattern=[[st,d,pick,drop] for _,_,st,d,pick,drop in v]
  key=shape
  if key in patterns and patterns[key]!=pattern:
   key+='.'+str(len(v))
   while key in patterns and patterns[key]!=pattern:key+='_'
  patterns[key]=pattern
  for st,*_ in pattern:stops[st]=points[st]
  rides.append(dict(line=line,kind=kind,head=trip['trip_headsign'],shape=shape,pattern=key,times=[s+shift for a,b,*_ in v for s in (a,b)]))
for s in z.open('shapes.txt'):
 if s.split(b',',1)[0].decode() in used:
  k,y,x,i,d=s.decode().strip().split(',')
  shapes[k].append([*xy(x,y),round(float(d)*1000)])
assert not used-set(shapes)
assert sum(1 for r in rides if r['kind']=='night' and r['times'][-2]>0 and r['times'][1]<16200)==186
for k,p in patterns.items():
 assert all(a[1]<=b[1] for a,b in zip(p,p[1:])),k
print(len(rides),len(stops),len(shapes),len(patterns))
with open('public/data/night.json','w') as f:
 json.dump(dict(rides=rides,patterns=patterns,shapes=shapes,stops=stops),f,separators=(',',':'),ensure_ascii=False)
