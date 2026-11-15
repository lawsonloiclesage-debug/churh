class Solution(object):
    def twoSum(self, nums, target):
        """
        :type nums: List[int]
        :type target: int
        :rtype: List[int]
        """
        indice = 1
        for index_i, i in enumerate(nums):
            for index_j, j in enumerate(nums[indice:]):
                if i + j == target:
                    return list((index_i,index_j))
                indice +=1

                
solution = Solution()

print(solution.twoSum([2,5,5,11],10))
