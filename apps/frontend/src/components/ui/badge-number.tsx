import { Badge } from '@/components/ui/badge'

const BadgeNumber = (number:number) => {
  return <Badge className='h-5 min-w-5 px-1 tabular-nums'>{number}</Badge>
}

export default BadgeNumber

